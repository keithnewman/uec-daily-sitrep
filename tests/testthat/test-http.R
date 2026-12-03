# The retry policy, and httr2 retrying real requests to a local test server (see
# http_test_app()). No requests leave the machine.

web <- webfakes::local_app_process(http_test_app())

test_that("only statuses that may change are transient", {
  expect_true(all(is_transient_status(c(408L, 429L, 500L, 502L, 503L, 504L))))
  # A 202 is NHS England's bot challenge, which doesn't go away.
  expect_false(any(is_transient_status(c(200L, 202L, 400L, 403L, 404L, 410L))))
})

test_that("the wait doubles after each try", {
  expect_identical(purrr::map_dbl(1:4, retry_backoff(5)), c(5, 10, 20, 40))
})

test_that("http_get() retries transient statuses, then returns the answer", {
  withr::local_options(uec.daily.sitrep.log_level = "warn")
  msgs <- testthat::capture_messages(
    res <- http_get(seq_url(web, "retry", c(503, 500, 200)), wait = 0)
  )
  expect_identical(server_calls(web, "retry"), 3L)
  expect_length(msgs, 2L)
  expect_match(msgs[[1]], "Attempt 1 of 3 .*/seq/retry.*HTTP 503")
  expect_match(msgs[[2]], "Attempt 2 of 3 .*HTTP 500")
  expect_identical(res$status_code, 200L)
  expect_match(rawToChar(res$content), "Answer 3")
})

test_that("http_get() returns a final status without retrying", {
  for (status in c(202L, 403L, 404L)) {
    id <- paste0("final", status)
    res <- http_get(seq_url(web, id, status), wait = 0)
    expect_identical(res$status_code, status)
    expect_identical(server_calls(web, id), 1L)
  }
  # Header names are lower case.
  expect_identical(res$headers[["content-type"]], "text/html")
})

test_that("http_get() returns the last transient status once out of tries", {
  withr::local_options(uec.daily.sitrep.log_level = "warn")
  msgs <- testthat::capture_messages(
    res <- http_get(seq_url(web, "out", 503), tries = 2L, wait = 0)
  )
  expect_identical(res$status_code, 503L)
  expect_identical(server_calls(web, "out"), 2L)
  # No "trying again" after the last try.
  expect_length(msgs, 1L)
  expect_match(msgs[[1]], "Attempt 1 of 2")
})

test_that("http_get() sends the query", {
  res <- http_get(web$url("/echo"), query = list(page = 2L, `_fields` = "date,source_url"))
  expect_identical(rawToChar(res$content), "page=2&_fields=date%2Csource_url")
})

test_that("fetch_page() parses a page found after a transient status", {
  withr::local_options(uec.daily.sitrep.log_level = "off")
  page <- fetch_page(seq_url(web, "page", c(502, 200)), wait = 0)
  expect_identical(rvest::html_text(rvest::html_element(page, "p")), "Answer 2")
})

test_that("fetch_page() treats the bot challenge as blocked, without retrying", {
  expect_error(fetch_page(seq_url(web, "waf", 202), wait = 0),
               "x-amzn-waf-action: challenge", class = "uec_fetch_blocked")
  expect_identical(server_calls(web, "waf"), 1L)
})

test_that("a network failure is retried, then aborts fetch() with curl's message", {
  withr::local_options(uec.daily.sitrep.log_level = "warn")
  msgs <- testthat::capture_messages(
    err <- expect_error(fetch_page(closed_url(), wait = 0), class = "uec_fetch_error")
  )
  expect_length(msgs, 2L)
  expect_match(msgs[[1]], "Attempt 1 of 3 .*the request failed")
  expect_match(conditionMessage(err), "request failed: .*[Cc]onnect")
  expect_no_match(conditionMessage(err), "Failed to perform HTTP request")
})

test_that("download_file() saves the body, retrying a transient status", {
  withr::local_options(uec.daily.sitrep.log_level = "off")
  path <- withr::local_tempfile(fileext = ".xlsx")
  url <- seq_url(web, "download", c(503, 200), zip = TRUE)
  expect_identical(download_file(url, path, wait = 0), path)
  expect_identical(server_calls(web, "download"), 2L)
  expect_true(is_zip_file(path))
})

test_that("download_file() aborts on an error status, without retrying a final one", {
  path <- withr::local_tempfile()
  expect_error(download_file(seq_url(web, "missing", 404), path, wait = 0), "HTTP 404")
  expect_identical(server_calls(web, "missing"), 1L)
})

test_that("error_text() gives one line, preferring the underlying cause", {
  err <- rlang::error_cnd("httr2_failure", message = "Failed to perform HTTP request.",
                          parent = simpleError("Couldn't connect:\n  port 9 refused"))
  expect_identical(error_text(err), "Couldn't connect: port 9 refused")
  expect_identical(error_text(simpleError("connection reset")), "connection reset")
})
