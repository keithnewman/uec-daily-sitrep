# Web requests, with retries, for the NHS England pages, API and workbooks.
#
# Retries happen at two levels:
# * httr2 (`req_retry()`, set up by `perform_get()`) retries network failures and transient
#   statuses (see `is_transient_status()`), waiting `wait`, then 2 * `wait`, ... seconds.
# * `with_retries()` retries an answer that arrived but can't be used, such as an HTTP 200 whose
#   body isn't the expected HTML or JSON, or a download that isn't an Excel workbook. httr2
#   can only decide from the status and headers, not from the body.

# Runs `attempt()` up to `tries` times, waiting `wait`, then 2 * `wait`, ... seconds between
# tries. `attempt()` returns a list whose `problem` is NULL on success, or a string saying
# what went wrong (which is logged as a warning before the next try). `done` is TRUE when the
# outcome is final however it turned out (e.g. a 404, or a failure httr2 already retried), so
# no retry is needed. Returns the last attempt's result.
with_retries <- function(attempt, what, tries = 3L, wait = 5) {
  for (i in seq_len(tries)) {
    result <- attempt()
    if (is.null(result$problem) || isTRUE(result$done)) {
      return(result)
    }
    if (i < tries) {
      delay <- retry_backoff(wait)(i)
      log_retry(i, tries, what, result$problem, delay)
      pause(delay)
    }
  }
  result
}

log_retry <- function(i, tries, what, problem, delay) {
  log_warn("Attempt {i} of {tries} to fetch {what} failed: {problem}. Trying again in {delay}s.")
}

pause <- function(seconds) {
  Sys.sleep(seconds)
}

# The wait before retry `i`: `wait`, then 2 * `wait`, 4 * `wait`, ...
retry_backoff <- function(wait) {
  force(wait)
  function(i) wait * 2^(i - 1L)
}

# Statuses where asking again shortly may work. Anything else is final: a 404 won't change,
# and NHS England's bot challenge (HTTP 202) doesn't go away.
is_transient_status <- function(status) {
  status %in% c(408L, 429L, 500L, 502L, 503L, 504L)
}

# Performs a GET request, which httr2 retries on network failures and transient statuses,
# logging each retry as `with_retries()` does. httr2 signals `httr2_retry` before it waits
# but doesn't say why, so the status is noted as each response is checked. The response is
# returned whatever its status, unless `error_status` is TRUE. `path` saves the body to a
# file.
perform_get <- function(url, query = list(), tries = 3L, wait = 5, path = NULL,
                        error_status = FALSE, timeout = 60) {
  what <- cli::format_inline("{.url {display_url(url, query)}}")
  last_status <- NULL
  req <- httr2::request(url) |>
    httr2::req_url_query(!!!query) |>
    httr2::req_timeout(timeout) |>
    httr2::req_retry(
      max_tries = tries,
      retry_on_failure = TRUE,
      is_transient = function(resp) {
        last_status <<- httr2::resp_status(resp)
        is_transient_status(last_status)
      },
      backoff = retry_backoff(wait)
    ) |>
    httr2::req_error(is_error = \(resp) error_status && httr2::resp_is_error(resp))
  withCallingHandlers(
    httr2::req_perform(req, path = path),
    httr2_retry = function(cnd) {
      problem <- if (is.null(last_status)) "the request failed" else paste("HTTP", last_status)
      last_status <<- NULL
      # httr2 signals after the last try too, when it won't try again.
      if (cnd$tries < tries) log_retry(cnd$tries, tries, what, problem, cnd$delay)
    }
  )
}

# Thin wrappers so tests can mock the network. `http_get()` returns the status, the body (raw)
# and the headers (a list with lower-case names), whatever the status.
http_get <- function(url, query = list(), tries = 3L, wait = 5) {
  resp <- perform_get(url, query, tries = tries, wait = wait)
  headers <- httr2::resp_headers(resp)
  list(
    status_code = httr2::resp_status(resp),
    content = if (httr2::resp_has_body(resp)) httr2::resp_body_raw(resp) else raw(),
    headers = stats::setNames(as.list(headers), tolower(names(headers)))
  )
}

# Saves `url` to `path`, aborting on an error status.
download_file <- function(url, path, tries = 3L, wait = 5) {
  perform_get(url, tries = tries, wait = wait, path = path, error_status = TRUE, timeout = 600)
  invisible(path)
}

# Fetches `url` (with `query`) and parses the body with `parse`, which returns NULL if the
# body isn't what was expected. Returns list(value, headers), or NULL if the server says the
# resource doesn't exist (a status in `missing`). A network failure or transient status is
# retried by httr2, and an unparseable body by `with_retries()`; if that doesn't work, or the
# status is anything else, it aborts with class `uec_fetch_error`. A bot-protection challenge
# isn't retried, because it doesn't go away: NHS England's CDN (AWS WAF) answers requests for
# its HTML pages from GitHub-hosted runners with one.
fetch <- function(url, query = list(), parse, what, missing = c(404L, 410L), tries = 3L,
                  wait = 5) {
  shown <- display_url(url, query)
  result <- with_retries(
    \() fetch_once(url, query, parse, what, missing, shown, tries, wait),
    what = cli::format_inline("{.url {shown}}"),
    tries = tries,
    wait = wait
  )
  if (is.null(result$problem)) {
    return(result[c("value", "headers")])
  }
  if (isTRUE(result$missing)) {
    return(NULL)
  }
  cli::cli_abort(
    c("Can't fetch {.url {shown}}.", "x" = "{result$problem}."),
    class = c(if (isTRUE(result$blocked)) "uec_fetch_blocked", "uec_fetch_error")
  )
}

# An HTML page: the parsed page, or NULL if it doesn't exist (404 or 410).
fetch_page <- function(url, tries = 3L, wait = 5) {
  fetch(url, parse = parse_html, what = "HTML", tries = tries, wait = wait)$value
}

# One fetch (which httr2 may already have retried). Only an unusable body is left for
# `with_retries()` to try again.
fetch_once <- function(url, query, parse, what, missing, shown, tries, wait) {
  start <- Sys.time()
  res <- tryCatch(http_get(url, query, tries = tries, wait = wait), error = identity)
  if (inherits(res, "error")) {
    return(list(problem = paste("request failed:", error_text(res)), done = TRUE))
  }
  status <- res$status_code
  size <- length(res$content)
  log_debug("GET {.url {shown}}: HTTP {status}, {format_size(size)}, in {format_elapsed(start)}.")
  if (status %in% missing) {
    return(list(problem = paste("HTTP", status), done = TRUE, missing = TRUE))
  }
  waf_action <- res$headers[["x-amzn-waf-action"]]
  if (!is.null(waf_action) || status == 202L) {
    return(list(
      problem = sprintf(
        "the site's bot protection answered with a challenge (HTTP %d%s)", status,
        if (is.null(waf_action)) "" else paste0(", x-amzn-waf-action: ", waf_action)
      ),
      done = TRUE,
      blocked = TRUE
    ))
  }
  if (status != 200L) {
    return(list(problem = paste("HTTP", status), done = TRUE))
  }
  value <- parse(res$content)
  if (is.null(value)) {
    return(list(problem = sprintf("HTTP 200 but no %s in the response (%d bytes)", what, size)))
  }
  list(value = value, headers = res$headers)
}

# One line saying why a request failed. httr2 wraps network errors ("Failed to perform HTTP
# request."), so use curl's message underneath, which says what went wrong.
error_text <- function(err) {
  msg <- conditionMessage(if (inherits(err$parent, "condition")) err$parent else err)
  trimws(gsub("\\s+", " ", cli::ansi_strip(msg)))
}

# A body with no root element (e.g. empty, or only whitespace or a comment) parses into a
# document with no nodes, which rvest can't search.
parse_html <- function(content) {
  page <- tryCatch(xml2::read_html(content), error = function(e) NULL)
  if (inherits(page, "xml_node")) page else NULL
}

parse_json <- function(content) {
  if (length(content) == 0L) {
    return(NULL)
  }
  tryCatch(
    jsonlite::fromJSON(rawToChar(content), simplifyVector = FALSE),
    error = function(e) NULL
  )
}

# The URL with its query string, for messages.
display_url <- function(url, query = list()) {
  if (length(query) == 0L) {
    return(url)
  }
  paste0(url, "?", paste(names(query), unlist(query), sep = "=", collapse = "&"))
}
