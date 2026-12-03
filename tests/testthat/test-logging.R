test_that("the log level comes from the option, then the environment, then the default", {
  withr::local_options(uec.daily.sitrep.log_level = NULL)
  withr::local_envvar(UEC_LOG_LEVEL = NA)
  expect_identical(pipeline_log_level(), "info")
  withr::local_envvar(UEC_LOG_LEVEL = "Debug")
  expect_identical(pipeline_log_level(), "debug")
  withr::local_options(uec.daily.sitrep.log_level = "warning")
  expect_identical(pipeline_log_level(), "warn")
})

test_that("an invalid log level is an error that says where it came from", {
  withr::local_options(uec.daily.sitrep.log_level = NULL)
  withr::local_envvar(UEC_LOG_LEVEL = "loud")
  expect_error(pipeline_log_level(), "UEC_LOG_LEVEL")
  withr::local_options(uec.daily.sitrep.log_level = 3)
  expect_error(pipeline_log_level(), "uec.daily.sitrep.log_level")
})

test_that("only messages at or above the level are shown", {
  n <- 2
  emit_all <- function() {
    log_debug("d {n}")
    log_info("i {n}")
    log_success("s {n}")
    log_warn("w {n}")
    log_error("e {n}")
  }
  withr::local_options(uec.daily.sitrep.log_level = "debug")
  msgs <- testthat::capture_messages(emit_all())
  expect_length(msgs, 5L)
  expected <- c("DEBUG.*d 2", "INFO.*i 2", "SUCCESS.*s 2", "WARN.*w 2", "ERROR.*e 2")
  purrr::walk2(msgs, expected, expect_match)

  withr::local_options(uec.daily.sitrep.log_level = "success")
  expect_length(testthat::capture_messages(emit_all()), 3L)

  withr::local_options(uec.daily.sitrep.log_level = "off")
  expect_no_message(emit_all())
})

test_that("log messages have a class for each level, so they can be muffled", {
  withr::local_options(uec.daily.sitrep.log_level = "info")
  expect_message(log_info("hello"), "hello", class = "uec_log_info")
  expect_message(log_warn("careful"), class = "uec_log")
})

test_that("messages are formatted even when hidden, so mistakes in them show up", {
  withr::local_options(uec.daily.sitrep.log_level = "off")
  expect_error(log_debug("{no_such_variable}"), "no_such_variable")
})

test_that("elapsed times and sizes are readable", {
  start <- as.POSIXct("2026-01-01 00:00:00", tz = "UTC")
  expect_identical(format_elapsed(start, start + 2.44), "2.4s")
  expect_identical(format_elapsed(start, start + 192), "3m 12s")
  expect_identical(format_size(2.5 * 1024^2), "2.5 Mb")
  expect_identical(format_n(1234567), "1,234,567")
})
