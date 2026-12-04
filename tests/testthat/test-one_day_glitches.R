# A long series for one trust and metric, one value per day from 1 December 2024.
glitch_series <- function(values, metric = "ga_adult_beds_open", trust_code = "RAL") {
  dplyr::tibble(
    year_end = 2025L,
    date = as.Date("2024-12-01") + seq_along(values) - 1L,
    trust_code = trust_code,
    metric = metric,
    value = values
  )
}

flagged <- function(values, ...) {
  out <- one_day_glitches(glitch_series(values), ...)
  out$date[out$glitch] - as.Date("2024-12-01") + 1L
}

test_that("one_day_glitches() flags a zero or a jump between steady days", {
  steady <- c(535, 540, 538, 0, 504, 509, 511, 506)
  expect_equal(as.integer(flagged(steady)), 4L)
  expect_equal(as.integer(flagged(replace(steady, 4, 210))), 4L)
  expect_equal(as.integer(flagged(replace(steady, 4, 990))), 4L)
  out <- one_day_glitches(glitch_series(steady))
  expect_equal(out$typical[out$glitch], stats::median(c(535, 540, 538, 504, 509, 511)))
  expect_equal(nrow(out), length(steady))
  expect_false(anyNA(out$glitch))
})

test_that("one_day_glitches() leaves real changes and small counts alone", {
  # Too small a change.
  expect_length(flagged(c(535, 540, 538, 500, 504, 509, 511)), 0L)
  # A lasting step, not a one-day jump.
  expect_length(flagged(c(535, 540, 538, 200, 204, 209, 211)), 0L)
  # Small counts: a ward closure opening and closing.
  expect_length(flagged(c(0, 2, 1, 14, 0, 1, 2)), 0L)
  # A figure that swings from day to day.
  expect_length(flagged(c(40, 12, 45, 90, 30, 70, 20)), 0L)
  # The first and last days have only one neighbour.
  expect_length(flagged(c(0, 535, 540, 538, 504, 509, 0)), 0L)
  # Too few figures around it (3 of the 6).
  expect_length(flagged(c(540, 0, 504, 509)), 0L)
})

test_that("one_day_glitches() skips missing values and keeps series apart", {
  # A missing day between the glitch and its neighbour is skipped over.
  expect_equal(as.integer(flagged(c(535, 540, 538, 0, NA, 504, 509, 511))), 4L)
  # Two trusts' series meeting in the sorted rows aren't neighbours.
  x <- dplyr::bind_rows(
    glitch_series(c(500, 502, 501, 503, 500), trust_code = "RAA"),
    glitch_series(c(20, 21, 20, 22, 21), trust_code = "RAB")
  )
  expect_false(any(one_day_glitches(x)$glitch))
  expect_equal(nrow(one_day_glitches(x[0, ])), 0L)
})

test_that("finding glitches never changes the figures", {
  trust <- glitch_series(c(535, 540, 538, 0, 504, 990, 509, 511, NA))
  before <- trust
  out <- one_day_glitches(trust)
  expect_true(any(out$glitch))
  # The input is untouched, and the check table carries the figures as reported.
  expect_identical(trust, before)
  expect_equal(out$value, trust$value[!is.na(trust$value)])

  # Silver validation flags the glitches but leaves silver, and so gold, as it was.
  silver <- gold_silver_fixture()
  week <- glitch_series(c(500, 502, 501, 0, 503, 500, 502))
  week$season <- "2024-25"
  week$region <- "London"
  week$trust_name <- "Trust RAL"
  week$sheet <- "x"
  silver$trust <- dplyr::bind_rows(silver$trust, week)
  copy <- silver
  agent <- interrogate_silver(silver, build_trust_dim(silver$trust), dplyr::tibble(
    season = "2024-25", year_end = 2025L,
    period_start = as.Date("2024-11-25"), period_end = as.Date("2025-03-30")
  ))
  expect_false(all(agent$report$passed[agent$report$table == "one_day_glitches"]))
  expect_identical(silver, copy)
  expect_equal(
    build_gold_season(silver, gold_footnotes_fixture()),
    build_gold_season(copy, gold_footnotes_fixture())
  )
})
