# Retries wait for real in the pipeline; in tests they don't wait at all.
local_no_pause <- function(env = parent.frame()) {
  testthat::local_mocked_bindings(pause = function(seconds) invisible(), .env = env)
}

# A response as http_get() returns it.
http_response <- function(status_code = 200L, body = "") {
  content <- if (is.raw(body)) body else charToRaw(body)
  list(status_code = as.integer(status_code), content = content)
}
