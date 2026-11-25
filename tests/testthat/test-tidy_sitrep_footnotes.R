# tidy_sitrep_footnotes() ---------------------------------------------------------

test_that("the 2024-25 sample footnotes are linked to their trusts", {
  bronze <- sample_bronze()
  s <- tidy_sitrep_cells(bronze$cells)
  fn <- tidy_sitrep_footnotes(bronze$footnotes, s$trust)
  expect_identical(nrow(fn), 2L)
  expect_identical(fn$trust_codes[fn$footnote_no == "2"], "RAL; RAP")
  expect_match(fn$sheets[[1]], "Total G&A beds")
})
