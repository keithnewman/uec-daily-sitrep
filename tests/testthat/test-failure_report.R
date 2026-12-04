# Runs a small targets pipeline in a temporary directory and returns its store.
failed_store <- function(targets_code) {
  dir <- withr::local_tempdir(.local_envir = parent.frame())
  withr::local_dir(dir)
  rlang::inject(targets::tar_script(!!targets_code, ask = FALSE))
  suppressMessages(
    try(targets::tar_make(callr_function = NULL, reporter = "silent"), silent = TRUE)
  )
  file.path(dir, "_targets")
}

test_that("a failure reading a workbook points at a layout change", {
  store <- failed_store(quote(list(
    targets::tar_target(years, 1:2),
    targets::tar_target(
      bronze,
      if (years == 2L) stop("Can't find the \"Region\" header row in sheet \"Flu\".") else years,
      pattern = map(years)
    )
  )))
  out <- pipeline_failure_report(store)
  expect_match(out, "probably changed the workbook layout", fixed = TRUE)
  expect_match(out, "- `bronze_[0-9a-f]+` \\(reading\\): Can't find the .Region. header row")
  expect_no_match(out, "validation check")

  file <- withr::local_tempfile(fileext = ".md")
  expect_invisible(pipeline_failure_report(store, file))
  expect_equal(paste(readLines(file), collapse = "\n"), out)
})

test_that("validation and download failures are explained, and other targets count as gold", {
  store <- failed_store(quote({
    targets::tar_option_set(error = "continue")
    list(
      targets::tar_target(build_urls, stop("No workbook found")),
      targets::tar_target(silver_validation, stop("Silver validation report: validation failed.")),
      targets::tar_target(gold_manifest, stop("disk full"))
    )
  }))
  out <- pipeline_failure_report(store)
  expect_match(out, "Finding or downloading a workbook failed", fixed = TRUE)
  expect_match(out, "A hard validation check failed", fixed = TRUE)
  expect_match(out, "- `gold_manifest` (gold): disk full", fixed = TRUE)
})

test_that("a run with no store or no errors says to read the log", {
  expect_match(pipeline_failure_report(tempfile()), "stopped before it started")
  store <- failed_store(quote(list(targets::tar_target(years, 1))))
  expect_match(pipeline_failure_report(store), "No target recorded an error")
})
