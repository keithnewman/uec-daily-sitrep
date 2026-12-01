# Web requests, with retries, for the NHS England pages and workbooks.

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

# Thin wrappers so tests can mock the network and the wait.
http_get <- function(url) {
  handle <- curl::new_handle(timeout = 60, connecttimeout = 30)
  res <- curl::curl_fetch_memory(url, handle = handle)
  list(status_code = res$status_code, content = res$content)
}

pause <- function(seconds) {
  Sys.sleep(seconds)
}

# Fetches an HTML page. Returns the parsed page, or NULL if the server says the page doesn't
# exist (404 or 410). Any other failure (a network error, another status, or a page with no
# HTML in it) is retried, and aborts if every try fails: a season must not be skipped as
# "unpublished" because of a temporary fault or a blocked request.
fetch_page <- function(url, tries = 3L, wait = 5) {
  result <- with_retries(\() fetch_page_once(url), what = cli::format_inline("{.url {url}}"),
                         tries = tries, wait = wait)
  if (is.null(result$problem)) {
    return(result$page)
  }
  if (isTRUE(result$done)) {
    return(NULL)
  }
  cli::cli_abort(c(
    "Can't fetch {.url {url}} after {tries} attempt{?s}.",
    "x" = "{result$problem}.",
    "i" = paste(
      "An empty page or a 403 from a server that works in a browser usually means the",
      "request was blocked (e.g. by the site's CDN)."
    )
  ))
}

fetch_page_once <- function(url) {
  start <- Sys.time()
  res <- tryCatch(http_get(url), error = identity)
  if (inherits(res, "error")) {
    return(list(problem = paste("request failed:", conditionMessage(res))))
  }
  status <- res$status_code
  size <- length(res$content)
  log_debug(
    "GET {.url {url}}: HTTP {status}, {format_size(size)}, in {format_elapsed(start)}."
  )
  if (status %in% c(404L, 410L)) {
    return(list(problem = paste("HTTP", status), done = TRUE))
  }
  if (status != 200L) {
    return(list(problem = paste("HTTP", status)))
  }
  # A body with no root element (e.g. empty, or only whitespace or a comment) parses into a
  # document with no nodes, which rvest can't search.
  page <- tryCatch(xml2::read_html(res$content), error = function(e) NULL)
  if (is.null(page) || !inherits(page, "xml_node")) {
    return(list(problem = sprintf("HTTP 200 but no HTML in the response (%d bytes)", size)))
  }
  list(page = page)
}
