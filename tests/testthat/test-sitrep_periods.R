# sitrep_periods() ----------------------------------------------------------------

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
