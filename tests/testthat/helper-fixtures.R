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

# Bronze read of the 2024-25 sample, cached so each test process reads it once.
sample_bronze <- local({
  cache <- NULL
  function() {
    if (is.null(cache)) cache <<- read_sitrep_workbook(sample_2425(), year_end = 2025)
    cache
  }
})
