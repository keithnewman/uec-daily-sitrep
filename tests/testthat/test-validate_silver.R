silver_fixture <- function() {
  date <- as.Date("2024-11-25") + 0:1
  trust <- tidyr::expand_grid(
    date = date,
    trust_code = c("RAL", "RH5"),
    metric = c("ga_adult_beds_open", "ga_adult_beds_occupied")
  )
  trust <- dplyr::bind_cols(
    dplyr::tibble(season = "2024-25", year_end = 2025L),
    trust[c("date")],
    region = "London",
    trust[c("trust_code")],
    trust_name = paste("Trust", trust$trust_code),
    sheet = "Adult G&A beds",
    trust[c("metric")],
    value = ifelse(trust$metric == "ga_adult_beds_open", 100, 90)
  )
  with_england(trust)
}

# The England rows are the sum of the trusts, so tests that change trust rows only trip
# the check they are aimed at.
with_england <- function(trust) {
  keys <- c("season", "year_end", "date", "sheet", "metric")
  england <- dplyr::distinct(trust[keys])
  england$value <- vapply(seq_len(nrow(england)), \(i) {
    match <- trust$date == england$date[[i]] & trust$metric == england$metric[[i]]
    sum(trust$value[match])
  }, numeric(1))
  england$aggregate <- "all_acute_trusts"
  list(trust = trust, england = england)
}

periods_fixture <- function() {
  dplyr::tibble(
    season = "2024-25", year_end = 2025L,
    period_start = as.Date("2024-11-25"), period_end = as.Date("2025-03-30")
  )
}

# Changing an occupied value (rather than an open one) keeps occupied <= open true.
occupied_row <- function(s) which(s$trust$metric == "ga_adult_beds_occupied")[[1]]

run_validation <- function(silver) {
  silver <- with_england(silver$trust)
  validate_silver(silver, build_trust_dim(silver$trust), periods_fixture())
}

test_that("clean silver tables pass", {
  report <- run_validation(silver_fixture())
  expect_named(report, c("table", "check", "column", "severity", "n", "n_failed", "passed"))
  expect_true(all(report$passed))
  expect_setequal(report$severity, c("stop", "warn"))
})

test_that("hard check failures stop with a validation error", {
  s <- silver_fixture()
  s$trust <- dplyr::bind_rows(s$trust, s$trust[1, ])
  expect_error(run_validation(s), class = "uec_validation_error")

  s <- silver_fixture()
  s$trust$value[[occupied_row(s)]] <- -1
  expect_error(run_validation(s), "non-negative")

  s <- silver_fixture()
  s$trust$value[[occupied_row(s)]] <- 1.5
  expect_error(run_validation(s), "whole numbers")

  s <- silver_fixture()
  s$trust$date[[1]] <- as.Date("2025-06-01")
  expect_error(run_validation(s), "workbook period")

  s <- silver_fixture()
  trusts <- build_trust_dim(s$trust)
  trusts <- trusts[trusts$trust_code != "RH5", ]
  expect_error(validate_silver(s, trusts, periods_fixture()), "trust dimension")

  s <- silver_fixture()
  s$trust$trust_code[[1]] <- "bad code"
  expect_error(run_validation(s), "capital letters")
})

test_that("the report is attached to the validation error", {
  s <- silver_fixture()
  s$trust$value[[occupied_row(s)]] <- -1
  err <- tryCatch(run_validation(s), uec_validation_error = function(e) e)
  expect_s3_class(err$report, "tbl_df")
  expect_false(all(err$report$passed))
})

test_that("soft check failures warn but do not stop", {
  s <- silver_fixture()
  i <- which(s$trust$metric == "ga_adult_beds_occupied")[[1]]
  s$trust$value[[i]] <- 150
  expect_warning(report <- run_validation(s), "occupied beds")
  expect_false(report$passed[report$check == "occupied beds do not exceed open beds"])
  expect_identical(report$severity[!report$passed], "warn")

  s <- silver_fixture()
  s$england$value[[1]] <- 1000
  expect_warning(
    report <- validate_silver(s, build_trust_dim(s$trust), periods_fixture()),
    "England aggregate"
  )
  expect_identical(report$check[!report$passed], "sum of trusts matches the England aggregate")
})

test_that("NA values pass the value checks", {
  s <- silver_fixture()
  s$trust$value[[1]] <- NA
  expect_true(all(run_validation(s)$passed))
})

test_that("every season passes silver validation (local pipeline-data/raw files only)", {
  raw <- testthat::test_path("..", "..", "pipeline-data", "raw")
  files <- list.files(raw, pattern = "^uec_sitrep_.*\\.xlsx$", full.names = TRUE)
  testthat::skip_if(length(files) == 0L, "no workbooks in pipeline-data/raw")
  bronze <- lapply(files, read_sitrep_workbook)
  cells <- dplyr::bind_rows(lapply(bronze, `[[`, "cells"))
  silver <- tidy_sitrep_cells(cells)
  trusts <- build_trust_dim(silver$trust)
  # Soft checks may warn on real data; only hard failures matter here.
  report <- suppressWarnings(validate_silver(silver, trusts, sitrep_periods(cells)))
  expect_true(all(report$passed[report$severity == "stop"]))
  expect_identical(nrow(sitrep_periods(cells)), length(files))
})

test_that("interrogate_silver() keeps small agents and a summary, without warning", {
  s <- silver_fixture()
  i <- which(s$trust$metric == "ga_adult_beds_occupied")[[1]]
  s$trust$value[[i]] <- 150
  s <- with_england(s$trust)
  v <- expect_no_warning(interrogate_silver(s, build_trust_dim(s$trust), periods_fixture()))
  expect_s3_class(v, "uec_validation")
  expect_length(v$agents, length(v$severity))
  expect_null(v$agents[[1]]$tbl)
  expect_false("tbl_checked" %in% names(v$agents[[1]]$validation_set))
  expect_false(all(v$report$passed))
  expect_warning(check_validation(v), "occupied beds")
})

test_that("write_validation_report() writes a self-contained HTML report", {
  s <- silver_fixture()
  s$trust$value[[occupied_row(s)]] <- -1
  s <- with_england(s$trust)
  v <- interrogate_silver(s, build_trust_dim(s$trust), periods_fixture())
  path <- file.path(withr::local_tempdir(), "reports", "silver.html")
  expect_identical(write_validation_report(v, path), path)
  html <- paste(readLines(path, warn = FALSE), collapse = "\n")
  expect_match(html, "<html lang=\"en\">", fixed = TRUE)
  expect_match(html, "Result: Failed", fixed = TRUE)
  expect_match(html, "values are non-negative or missing", fixed = TRUE)
  expect_match(html, "Trust daily values (trust)", fixed = TRUE)
  expect_no_match(html, "<script", fixed = TRUE)
  expect_error(write_validation_report(list(), path), "interrogate_silver")
})

test_that("validate_silver() writes the report before stopping", {
  s <- silver_fixture()
  s$trust$value[[occupied_row(s)]] <- -1
  s <- with_england(s$trust)
  path <- file.path(withr::local_tempdir(), "silver.html")
  expect_error(
    validate_silver(s, build_trust_dim(s$trust), periods_fixture(), report_file = path),
    class = "uec_validation_error"
  )
  expect_true(file.exists(path))
})

test_that("silver validation warns about one-day glitches", {
  date <- as.Date("2024-11-25") + 0:6
  trust <- dplyr::tibble(
    season = "2024-25", year_end = 2025L, date = date, region = "London",
    trust_code = "RAL", trust_name = "Trust RAL", sheet = "Adult G&A beds",
    metric = "ga_adult_beds_open", value = c(500, 502, 501, 0, 503, 500, 502)
  )
  silver <- with_england(trust)
  expect_warning(
    report <- validate_silver(silver, build_trust_dim(trust), periods_fixture()),
    "isolated zero"
  )
  glitches <- report[report$table == "one_day_glitches", ]
  expect_equal(glitches$passed, c(FALSE, TRUE))
  expect_equal(glitches$n_failed, c(1, 0))
  expect_true(all(report$passed[report$table != "one_day_glitches"]))
})
