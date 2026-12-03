# Web requests, with retries, for the NHS England pages, API and workbooks.

# Runs `attempt()` up to `tries` times, waiting `wait`, then 2 * `wait`, ... seconds between
# tries. `attempt()` returns a list whose `problem` is NULL on success, or a string saying
# what went wrong (which is logged as a warning before the next try). `done` is TRUE when the
# outcome is final however it turned out (e.g. a 404), so no retry is needed. Returns the
# last attempt's result.
with_retries <- function(attempt, what, tries = 3L, wait = 5) {
  for (i in seq_len(tries)) {
    result <- attempt()
    if (is.null(result$problem) || isTRUE(result$done)) {
      return(result)
    }
    if (i < tries) {
      delay <- wait * 2^(i - 1L)
      problem <- result$problem
      log_warn(
        "Attempt {i} of {tries} to fetch {what} failed: {problem}. Trying again in {delay}s."
      )
      pause(delay)
    }
  }
  result
}

# Thin wrappers so tests can mock the network and the wait. Returns the status, the body (raw)
# and the headers (a list with lower-case names), whatever the status.
http_get <- function(url, query = list()) {
  resp <- httr2::request(url) |>
    httr2::req_url_query(!!!query) |>
    httr2::req_timeout(60) |>
    httr2::req_error(is_error = \(resp) FALSE) |>
    httr2::req_perform()
  headers <- httr2::resp_headers(resp)
  list(
    status_code = httr2::resp_status(resp),
    content = if (httr2::resp_has_body(resp)) httr2::resp_body_raw(resp) else raw(),
    headers = stats::setNames(as.list(headers), tolower(names(headers)))
  )
}

pause <- function(seconds) {
  Sys.sleep(seconds)
}

# Fetches `url` (with `query`) and parses the body with `parse`, which returns NULL if the
# body isn't what was expected. Returns list(value, headers), or NULL if the server says the
# resource doesn't exist (a status in `missing`). Any other failure (a network error, another
# status, or an unparseable body) is retried, and aborts with class `uec_fetch_error` if every
# try fails. A bot-protection challenge isn't retried, because it doesn't go away: NHS
# England's CDN (AWS WAF) answers requests for its HTML pages from GitHub-hosted runners with
# one.
fetch <- function(url, query = list(), parse, what, missing = c(404L, 410L), tries = 3L,
                  wait = 5) {
  shown <- display_url(url, query)
  result <- with_retries(
    \() fetch_once(url, query, parse, what, missing, shown),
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

fetch_once <- function(url, query, parse, what, missing, shown) {
  start <- Sys.time()
  res <- tryCatch(http_get(url, query), error = identity)
  if (inherits(res, "error")) {
    return(list(problem = paste("request failed:", conditionMessage(res))))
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
    return(list(problem = paste("HTTP", status)))
  }
  value <- parse(res$content)
  if (is.null(value)) {
    return(list(problem = sprintf("HTTP 200 but no %s in the response (%d bytes)", what, size)))
  }
  list(value = value, headers = res$headers)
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
