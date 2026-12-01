# The fixtures are saved copies of the NHS pages, so these tests make no
# requests to the NHS website. Refresh them by hand if the page layout changes.
mock_nhs_pages <- function(env = parent.frame()) {
  testthat::local_mocked_bindings(
    http_get = function(url) {
      fixture <- switch(
        url,
        "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2021-22/" = "sitrep-page-2021-22.html", #nolint: line_length_linter
        "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2024-25/" = "sitrep-page-2024-25.html", #nolint: line_length_linter
        NULL
      )
      if (is.null(fixture)) {
        return(http_response(404L, "<html><body>Not found</body></html>"))
      }
      path <- test_path("fixtures", fixture)
      http_response(200L, readBin(path, "raw", file.size(path)))
    },
    .env = env
  )
}

test_that("get_download_url() finds the Excel data file", {
  mock_nhs_pages()
  expect_identical(
    get_download_url(2022),
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2022/04/UEC-Daily-SitRep-Web-File-Timeseries.xlsx" #nolint: line_length_linter
  )
  expect_identical(
    get_download_url(2025),
    "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2025/04/Web-File-Timeseries-UEC-Daily-SitRep.xlsx" #nolint: line_length_linter
  )
})

test_that("get_download_url() returns NA with a warning if the page is missing", {
  mock_nhs_pages()
  expect_warning(result <- get_download_url(2030), "2030")
  expect_identical(result, NA_character_)
})

test_that("get_download_url() returns NA with a warning if there is no Excel file", {
  testthat::local_mocked_bindings(
    http_get = function(url) {
      http_response(200L, "<html><body><a href='report.pdf'>Report</a></body></html>")
    }
  )
  expect_warning(result <- get_download_url(2026), "No Excel file")
  expect_identical(result, NA_character_)
})

test_that("get_download_url() handles a vector of years, keeping order", {
  mock_nhs_pages()
  expect_warning(
    result <- get_download_url(c(2022, 2030, 2025)),
    "2030"
  )
  expect_length(result, 3L)
  expect_match(result[[1]], "UEC-Daily-SitRep-Web-File-Timeseries\\.xlsx$")
  expect_true(is.na(result[[2]]))
  expect_match(result[[3]], "Web-File-Timeseries-UEC-Daily-SitRep\\.xlsx$")
})

test_that("a 404 or 410 means unpublished, with no retry", {
  for (status in c(404L, 410L)) {
    calls <- 0L
    testthat::local_mocked_bindings(http_get = function(url) {
      calls <<- calls + 1L
      http_response(status)
    })
    expect_null(fetch_page("https://example.org/"))
    expect_identical(calls, 1L)
  }
})

test_that("an empty page is retried, then aborts rather than skipping the season", {
  local_no_pause()
  calls <- 0L
  testthat::local_mocked_bindings(http_get = function(url) {
    calls <<- calls + 1L
    http_response(200L, "\n\n")
  })
  expect_error(get_download_url(2022), "no HTML in the response")
  expect_identical(calls, 3L)
})

test_that("network errors and other statuses are retried, then abort", {
  local_no_pause()
  testthat::local_mocked_bindings(http_get = function(url) stop("Timeout was reached"))
  expect_error(fetch_page("https://example.org/", tries = 2L), "Timeout was reached")
  testthat::local_mocked_bindings(http_get = function(url) http_response(403L))
  expect_error(fetch_page("https://example.org/"), "HTTP 403")
})

test_that("a failed request that then succeeds is used, with the wait growing each time", {
  waits <- numeric()
  testthat::local_mocked_bindings(pause = function(seconds) waits <<- c(waits, seconds))
  responses <- list(http_response(503L), http_response(200L, ""),
                    http_response(200L, "<html><body><p>Hi</p></body></html>"))
  testthat::local_mocked_bindings(http_get = function(url) {
    r <- responses[[1]]
    responses <<- responses[-1]
    r
  })
  withr::local_options(uec.daily.sitrep.log_level = "warn")
  msgs <- testthat::capture_messages(page <- fetch_page("https://example.org/", wait = 2))
  expect_length(msgs, 2L)
  expect_match(msgs[[1]], "WARN.*Attempt 1 of 3 .*HTTP 503")
  expect_match(msgs[[2]], "Attempt 2 of 3 .*no HTML")
  expect_identical(rvest::html_text(rvest::html_element(page, "p")), "Hi")
  expect_identical(waits, c(2, 4))
})

test_that("get_site_url() returns correct URL for atomic year input", {
  expect_identical(
    get_site_url(2020),
    "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2019-20/" #nolint: line_length_linter
  )
})

test_that("get_site_url() returns correct URL for vector year input", {
  expect_identical(
    get_site_url(2021:2024),
    c(
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2020-21/", #nolint: line_length_linter
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2021-22/", #nolint: line_length_linter
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2022-23/", #nolint: line_length_linter
      "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2023-24/" #nolint: line_length_linter
    )
  )
})
