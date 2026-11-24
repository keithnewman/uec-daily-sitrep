test_that("get_download_url() finds the Excel data file", {
  skip_if_offline(host = "www.england.nhs.uk")
  expect_identical(
    get_download_url(2022),
    c(href = "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2022/04/UEC-Daily-SitRep-Web-File-Timeseries.xlsx") #nolint: line_length_linter
  )
  expect_identical(
    get_download_url(2025),
    c(href = "https://www.england.nhs.uk/statistics/wp-content/uploads/sites/2/2025/04/Web-File-Timeseries-UEC-Daily-SitRep.xlsx") #nolint: line_length_linter
  )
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
