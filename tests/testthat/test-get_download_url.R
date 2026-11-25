# The fixtures are saved copies of the NHS pages, so these tests make no
# requests to the NHS website. Refresh them by hand if the page layout changes.
mock_nhs_pages <- function(env = parent.frame()) {
  testthat::local_mocked_bindings(
    read_html = function(x, ...) {
      fixture <- switch(
        x,
        "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2021-22/" = "sitrep-page-2021-22.html", #nolint: line_length_linter
        "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/urgent-and-emergency-care-daily-situation-reports-2024-25/" = "sitrep-page-2024-25.html", #nolint: line_length_linter
        stop("No fixture for URL: ", x)
      )
      xml2::read_html(test_path("fixtures", fixture))
    },
    .package = "rvest",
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
    read_html = function(x, ...) {
      xml2::read_html("<html><body><a href='report.pdf'>Report</a></body></html>")
    },
    .package = "rvest"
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
