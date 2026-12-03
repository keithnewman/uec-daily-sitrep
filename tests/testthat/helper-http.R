# Retries wait for real in the pipeline; in tests they don't wait at all.
local_no_pause <- function(env = parent.frame()) {
  testthat::local_mocked_bindings(pause = function(seconds) invisible(), .env = env)
}

# A response as http_get() returns it.
http_response <- function(status_code = 200L, body = "") {
  content <- if (is.raw(body)) body else charToRaw(body)
  list(status_code = as.integer(status_code), content = content)
}

# A local web server for testing requests end to end, run with webfakes::local_app_process().
# Endpoints:
# * /seq/<id>?status=<statuses>: answers the nth request for <id> with the nth of the
#   comma-separated <statuses> (the last once they run out). A 200 is a small HTML page, or
#   the start of a zip file (as an .xlsx is) with `&zip`. A 202 carries AWS WAF's challenge
#   header. Build these URLs with seq_url().
# * /calls/<id>: how many requests /seq/<id>/... has had, as text.
# * /echo: the request's query string, as text.
# Use a new <id> in each test, so that the counts don't mix.
http_test_app <- function() {
  app <- webfakes::new_app()
  app$locals$calls <- list()
  app$get("/seq/:id", function(req, res) {
    id <- req$params$id
    n <- (req$app$locals$calls[[id]] %||% 0L) + 1L
    req$app$locals$calls[[id]] <- n
    statuses <- as.integer(strsplit(req$query$status, ",", fixed = TRUE)[[1]])
    status <- statuses[[min(n, length(statuses))]]
    res$set_status(status)
    if (status == 202L) res$set_header("X-Amzn-Waf-Action", "challenge")
    if (status == 200L && "zip" %in% names(req$query)) {
      res$set_type("application/octet-stream")
      return(res$send(as.raw(c(0x50, 0x4b, 0x03, 0x04))))
    }
    res$set_type("text/html")
    res$send(sprintf("<html><body><p>Answer %d</p></body></html>", n))
  })
  app$get("/calls/:id", function(req, res) {
    res$send(as.character(req$app$locals$calls[[req$params$id]] %||% 0L))
  })
  app$get("/echo", function(req, res) {
    res$send(req$query_string)
  })
  app
}

seq_url <- function(web, id, statuses, zip = FALSE) {
  web$url(paste0("/seq/", id, "?status=", paste(statuses, collapse = ","), if (zip) "&zip"))
}

# The number of requests the test server has had for `id`.
server_calls <- function(web, id) {
  resp <- httr2::req_perform(httr2::request(web$url(paste0("/calls/", id))))
  as.integer(httr2::resp_body_string(resp))
}

# A URL where nothing is listening, so connecting fails at once.
closed_url <- function() {
  server <- webfakes::new_app_process(webfakes::new_app())
  url <- server$url("/")
  server$stop()
  url
}
