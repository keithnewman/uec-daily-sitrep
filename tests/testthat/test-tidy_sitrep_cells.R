# tidy_sitrep_cells() -----------------------------------------------------------

test_that("multi-metric blocks are forward-filled and typed", {
  s <- tidy_sitrep_cells(make_cells(flu_matrix()))
  expect_named(
    s$trust,
    c("season", "year_end", "date", "region", "trust_code", "trust_name", "sheet", "metric",
      "value")
  )
  expect_identical(nrow(s$trust), 8L)
  expect_identical(unique(s$trust$season), "2024-25")
  expect_identical(sort(unique(s$trust$date)), as.Date(c("2024-11-25", "2024-11-26")))
  expect_setequal(s$trust$metric, c("flu_ga_beds_occupied", "flu_cc_beds_occupied"))
  # The CC column of each block takes the date from the G&A column to its left.
  x <- s$trust[s$trust$trust_code == "RAL" & s$trust$metric == "flu_cc_beds_occupied", ]
  expect_identical(x$date, as.Date(c("2024-11-25", "2024-11-26")))
  expect_type(s$trust$value, "double")
})

test_that("dashes become NA, footnote markers are stripped, England rows split off", {
  s <- tidy_sitrep_cells(make_cells(flu_matrix()))
  expect_setequal(s$trust$trust_code, c("RAL", "RA4"))
  ral <- s$trust[s$trust$trust_code == "RAL" & s$trust$date == as.Date("2024-11-26"), ]
  expect_identical(ral$value[ral$metric == "flu_ga_beds_occupied"], NA_real_)
  expect_identical(sum(is.na(s$trust$value)), 2L)
  expect_false(any(grepl("ENGLAND", s$trust$trust_name)))
  expect_identical(nrow(s$england), 8L)
  expect_setequal(s$england$aggregate, c("all_acute_trusts", "type_1_acute_trusts"))
})

test_that("single-metric sheets take dates from the header row", {
  m <- rbind(
    c("NHS England Region", NA, "Code", "Name", "45621", "45622"),
    c("-", NA, "-", "ENGLAND (All Acute Trusts)", "0", "1"),
    rep(NA, 6),
    c("London", NA, "RAL", "Royal Free London NHS Foundation Trust", "0", "1")
  )
  s <- tidy_sitrep_cells(make_cells(m, sheet = "A&E Closures"))
  expect_identical(unique(s$trust$metric), "ae_closures")
  expect_identical(s$trust$date, as.Date(c("2024-11-25", "2024-11-26")))
  expect_identical(s$trust$value, c(0, 1))
})

test_that("curly quotes and stray whitespace in sheet names and labels still match", {
  m <- rbind(
    c(NA, NA, NA, NA, "45621"),
    c("NHS England Region", NA, "Code", "Name",
      "Adult G&A beds unavailable to non-covid admissions “void”"),
    c("London", NA, "RAL", "Royal Free", "4")
  )
  s <- tidy_sitrep_cells(make_cells(m, sheet = "Adult G&A beds "))
  expect_identical(s$trust$metric, "ga_adult_beds_void")
  expect_identical(s$trust$sheet, "Adult G&A beds")
})

test_that("unknown labels and non-numeric values are errors", {
  m <- flu_matrix()
  m[2, 6] <- "Something new"
  expect_error(tidy_sitrep_cells(make_cells(m)), "Something new")
  m <- flu_matrix()
  m[6, 5] <- "n/a"
  expect_error(tidy_sitrep_cells(make_cells(m)), "n/a")
  m <- flu_matrix()
  m[2, 1] <- "Area"
  expect_error(tidy_sitrep_cells(make_cells(m)), "Region")
})

test_that("tidy_sitrep_cells() rejects bad input", {
  expect_error(tidy_sitrep_cells(data.frame(x = 1)), "cells")
})

test_that("the 2024-25 sample workbook gives 32 metrics and the England total", {
  s <- tidy_sitrep_cells(sample_bronze()$cells)
  expect_identical(length(unique(s$trust$metric)), 32L)
  expect_gt(length(unique(s$trust$trust_code)), 120L)
  eng <- s$england[s$england$aggregate == "all_acute_trusts" &
                     s$england$metric == "ga_total_beds_open" &
                     s$england$date == as.Date("2024-11-25"), ]
  expect_identical(eng$value, 101818)
})

# The 2026-27 layout: a single-metric sheet with a column counter to the right of the table,
# in the row between the England rows and the trusts.
counter_matrix <- function() {
  rbind(
    c("NHS England Region", NA, "Code", "Name", "46349", "46350", NA, NA),
    c("-", NA, "-", "ENGLAND (All Acute Trusts)", "1893", "1810", NA, NA),
    c(NA, NA, NA, NA, NA, NA, "11", "12"),
    c("London", NA, "RAL", "Royal Free London NHS Foundation Trust", "16", "-", NA, NA)
  )
}

test_that("cells outside both the table's columns and rows are dropped", {
  s <- tidy_sitrep_cells(make_cells(counter_matrix(), sheet = "Covid Total Patients",
                                    year_end = 2027L))
  expect_identical(unique(s$trust$metric), "covid_beds_occupied")
  expect_identical(s$trust$value, c(16, NA))
  expect_identical(s$england$value, c(1893, 1810))
})

test_that("a stray value inside the table's columns or rows is still an error", {
  m <- counter_matrix()
  m[3, 5] <- "7"
  expect_error(tidy_sitrep_cells(make_cells(m, sheet = "Covid Total Patients", year_end = 2027L)),
               "has no trust name")
  m <- counter_matrix()
  m[4, 7] <- "7"
  expect_error(tidy_sitrep_cells(make_cells(m, sheet = "Covid Total Patients", year_end = 2027L)),
               "has no header")
})

test_that("the 2026-27 sheets map to their metrics", {
  staff <- tidy_sitrep_cells(make_cells(counter_matrix(), sheet = "Total Absences",
                                        year_end = 2027L))
  expect_identical(unique(staff$trust$metric), "staff_absences")
  expect_identical(unique(staff$trust$sheet), "Total Absences")
})

test_that("labels match whatever their case, and renamed labels have their own lookup row", {
  m <- flu_matrix()
  m[2, c(5, 7)] <- "g&a FLU Beds"
  s <- tidy_sitrep_cells(make_cells(m))
  expect_setequal(unique(s$trust$metric), c("flu_ga_beds_occupied", "flu_cc_beds_occupied"))

  paed <- rbind(
    c(NA, NA, NA, NA, "46349", NA),
    c("NHS England Region", NA, "Code", "Name", "Paediatric G&A beds open", "Paeds G&A beds occ'd"),
    c("London", NA, "RAL", "Royal Free London NHS Foundation Trust", "10", "8")
  )
  s <- tidy_sitrep_cells(make_cells(paed, sheet = "Paediatric G&A beds", year_end = 2027L))
  expect_identical(s$trust$metric, c("ga_paed_beds_occupied", "ga_paed_beds_open"))
})

test_that("no two lookup rows for a sheet have the same label once normalised", {
  lookup <- metric_lookup()
  key <- paste(lookup$sheet, normalise_label(lookup$label))
  expect_identical(anyDuplicated(key), 0L)
})

test_that("the 2026-27 workbook parses (local pipeline-data/raw file only)", {
  f <- testthat::test_path("..", "..", "pipeline-data", "raw", "uec_sitrep_2026-27.xlsx")
  testthat::skip_if_not(file.exists(f), "no 2026-27 workbook in pipeline-data/raw")
  s <- tidy_sitrep_cells(read_sitrep_workbook(f)$cells)
  expect_true(all(c("covid_beds_occupied", "staff_absences", "ga_paed_beds_open",
                    "ga_adult_beds_open", "ae_closures") %in% s$trust$metric))
  # NHS England stopped publishing void beds in 2026-27.
  expect_false(any(grepl("_void$", s$trust$metric)))
})
