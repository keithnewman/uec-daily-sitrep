# Builds a bronze-style cell table from a character matrix (NA = empty cell).
make_cells <- function(m, sheet = "Flu", year_end = 2025L, first_row = 14L) {
  idx <- which(!is.na(m), arr.ind = TRUE)
  idx <- idx[order(idx[, "row"], idx[, "col"]), , drop = FALSE]
  dplyr::tibble(
    source_file = "test.xlsx",
    year_end = year_end,
    sheet = sheet,
    row = first_row + idx[, "row"] - 1L,
    col = unname(idx[, "col"]),
    value = m[idx],
    period = "25 November 2024 - 30 March 2025",
    published = "03 April 2025",
    revised = "-"
  )
}

flu_matrix <- function() {
  rbind(
    c(NA, NA, NA, NA, "45621", NA, "45622", NA),
    c("NHS England Region", NA, "Code", "Name",
      "G&A flu beds", "CC flu beds", "G&A flu beds", "CC flu beds"),
    c("-", NA, "-", "ENGLAND (All Acute Trusts)", "5", "2", "6", "2"),
    c("-", NA, "-", "ENGLAND (Type 1 Acute Trusts)", "5", "2", "6", "2"),
    rep(NA, 8),
    c("London", NA, "RAL", "Royal Free London NHS Foundation Trust", "3", "1", "-", "1"),
    c("South West", NA, "RA4*", "Yeovil District Hospital NHS Foundation Trust",
      "2", " - ", "4", "1")
  )
}

sample_2425 <- function() {
  system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx", package = "uec.daily.sitrep")
}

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

test_that("periods are parsed from text, published dates from text or serials", {
  cells <- dplyr::bind_rows(
    make_cells(flu_matrix()),
    dplyr::mutate(
      make_cells(flu_matrix(), year_end = 2024L),
      period = "20 November 2023 - 31 March 2024", published = "45387"
    ),
    dplyr::mutate(make_cells(flu_matrix(), year_end = 2024L), period = NA, published = NA)
  )
  p <- sitrep_periods(cells)
  expect_identical(p$season, c("2023-24", "2024-25"))
  expect_identical(p$period_start, as.Date(c("2023-11-20", "2024-11-25")))
  expect_identical(p$period_end, as.Date(c("2024-03-31", "2025-03-30")))
  expect_identical(p$published, as.Date(c("2024-04-05", "2025-04-03")))
})

test_that("build_trust_dim() records seasons and mergers", {
  trust <- dplyr::bind_rows(
    tidy_sitrep_cells(make_cells(flu_matrix(), year_end = 2023L))$trust,
    tidy_sitrep_cells(make_cells(flu_matrix()[-7, ], year_end = 2025L))$trust
  )
  d <- build_trust_dim(trust)
  expect_identical(d$trust_code, c("RA4", "RAL"))
  ra4 <- d[d$trust_code == "RA4", ]
  expect_identical(ra4$seasons, "2022-23")
  expect_identical(ra4$successor_code, "RH5")
  expect_identical(ra4$merged_on, as.Date("2023-04-01"))
  ral <- d[d$trust_code == "RAL", ]
  expect_identical(ral$seasons, "2022-23; 2024-25")
  expect_identical(ral$last_season, "2024-25")
  expect_true(is.na(ral$successor_code))
})

test_that("the 2024-25 sample workbook goes through the silver layer", {
  bronze <- read_sitrep_workbook(sample_2425(), year_end = 2025)
  s <- tidy_sitrep_cells(bronze$cells)
  expect_identical(length(unique(s$trust$metric)), 32L)
  expect_gt(length(unique(s$trust$trust_code)), 120L)
  eng <- s$england[s$england$aggregate == "all_acute_trusts" &
                     s$england$metric == "ga_total_beds_open" &
                     s$england$date == as.Date("2024-11-25"), ]
  expect_identical(eng$value, 101818)

  d <- build_trust_dim(s$trust)
  expect_identical(d$successor_code[d$trust_code == "RAP"], "RAL")

  fn <- tidy_sitrep_footnotes(bronze$footnotes, s$trust)
  expect_identical(nrow(fn), 2L)
  expect_identical(fn$trust_codes[fn$footnote_no == "2"], "RAL; RAP")
  expect_match(fn$sheets[[1]], "Total G&A beds")
})

test_that("bad inputs give clear errors", {
  expect_error(tidy_sitrep_cells(data.frame(x = 1)), "cells")
  expect_error(build_trust_dim(data.frame(x = 1)), "trust")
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
