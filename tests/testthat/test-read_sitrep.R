sample_2425 <- function() {
  system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx", package = "uec.daily.sitrep")
}

test_that("read_sitrep_sheet() returns one row per non-empty cell, all text", {
  x <- read_sitrep_sheet(sample_2425(), "Total G&A beds", year_end = 2025)
  expect_named(
    x,
    c("source_file", "year_end", "sheet", "row", "col", "value", "period", "published", "revised")
  )
  expect_type(x$value, "character")
  expect_false(anyNA(x$value))
  expect_true(all(x$sheet == "Total G&A beds"))
  expect_true(all(x$year_end == 2025L))
  expect_identical(unique(x$source_file), basename(sample_2425()))
  # Date serial above the first column of the first block, England aggregate value.
  expect_identical(x$value[x$row == 14 & x$col == 5], "45621")
  expect_identical(x$value[x$row == 16 & x$col == 5], "101818")
})

test_that("metadata is repeated on every row of a sheet", {
  x <- read_sitrep_sheet(sample_2425(), "Flu", year_end = 2025)
  expect_length(unique(x$period), 1L)
  expect_false(is.na(x$period[[1]]))
  expect_false(anyNA(x$published))
})

test_that("footnotes go in their own table and not in the cells", {
  fn <- read_sitrep_footnotes(sample_2425(), "Total G&A beds", year_end = 2025)
  expect_identical(fn$footnote_no, c("1", "2"))
  expect_match(fn$text[[1]], "Wirral")
  expect_match(fn$text[[2]], "North Middlesex")
  cells <- read_sitrep_sheet(sample_2425(), "Total G&A beds", year_end = 2025)
  expect_false(any(cells$row %in% fn$row))
  expect_false(any(grepl("cyber incident", cells$value)))
})

test_that("read_sitrep_workbook() reads every sheet", {
  w <- read_sitrep_workbook(sample_2425(), year_end = 2025)
  expect_named(w, c("cells", "footnotes"))
  expect_length(unique(w$cells$sheet), 15L)
  expect_setequal(unique(w$footnotes$sheet), unique(w$cells$sheet))
})

test_that("year_end is taken from the file name when not supplied", {
  d <- withr::local_tempdir()
  f <- file.path(d, "uec_sitrep_2025-26.xlsx")
  file.copy(sample_2425(), f)
  expect_identical(resolve_year_end(f, NULL), 2026L)
  expect_identical(resolve_year_end(f, 2030), 2030L)
  expect_error(resolve_year_end("whatever.xlsx", NULL), "season")
  expect_error(read_sitrep_sheet(f, "Flu")$year_end[[1]], NA)
})

test_that("footnote-free workbooks give an empty footnote table", {
  f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep-2526-ed389pw.xlsx",
                   package = "uec.daily.sitrep")
  fn <- read_sitrep_footnotes(f, "Flu", year_end = 2026)
  expect_identical(nrow(fn), 0L)
  expect_gt(nrow(read_sitrep_sheet(f, "Flu", year_end = 2026)), 0L)
})

test_that("bad inputs give clear errors", {
  expect_error(read_sitrep_sheet("nope.xlsx", "Flu", 2025), "existing file")
  expect_error(read_sitrep_sheet(sample_2425(), "Nope", 2025), "Nope")
})

test_that("every season's workbook parses (local pipeline-data/raw files only)", {
  raw <- testthat::test_path("..", "..", "pipeline-data", "raw")
  files <- list.files(raw, pattern = "^uec_sitrep_.*\\.xlsx$", full.names = TRUE)
  testthat::skip_if(length(files) == 0L, "no workbooks in pipeline-data/raw")
  for (f in files) {
    w <- read_sitrep_workbook(f)
    expect_gt(nrow(w$cells), 0L)
    expect_false(all(is.na(w$cells$period)), label = basename(f))
  }
})
