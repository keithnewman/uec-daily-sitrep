# build_trust_dim() ----------------------------------------------------------------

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

test_that("build_trust_dim() links the 2024-25 sample mergers", {
  d <- build_trust_dim(tidy_sitrep_cells(sample_bronze()$cells)$trust)
  expect_identical(d$successor_code[d$trust_code == "RAP"], "RAL")
})

test_that("build_trust_dim() rejects bad input", {
  expect_error(build_trust_dim(data.frame(x = 1)), "trust")
})
