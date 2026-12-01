#' Tidy bronze footnotes into silver footnotes
#'
#' @description
#' `tidy_sitrep_footnotes()` collapses the bronze footnotes (repeated on
#' every sheet) to one row per season and footnote, and links each one to
#' the trusts it mentions.
#'
#' @details
#' A footnote is linked to a trust when the trust's name, without "The" and
#' the "NHS Trust" or "NHS Foundation Trust" suffix, appears in the footnote
#' text. This copes with small differences such as "University Hospital" in
#' the data and "University Hospitals" in a footnote.
#'
#' Multi-value columns (`sheets`, `trust_codes`) are strings separated by
#' `"; "`.
#'
#' @param footnotes A bronze footnote table, as returned in the `footnotes`
#'   element of [read_sitrep_workbook()].
#' @param trust A table with `trust_code` and `trust_name` columns, such as the
#'   `trust` element of [tidy_sitrep_cells()]. Every name a trust has had is
#'   used for matching.
#' @return A tibble.
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   tidy_sitrep_footnotes(bronze$footnotes, silver$trust)
#' }
tidy_sitrep_footnotes <- function(footnotes, trust) {
  check_columns(footnotes, c("year_end", "sheet", "footnote_no", "text"), "footnotes")
  check_columns(trust, c("trust_code", "trust_name"), "trust")
  log_debug("Tidying {nrow(footnotes)} footnote row{?s}.")
  notes <- footnotes |>
    dplyr::mutate(
      text = stringr::str_squish(.data$text),
      sheet = stringr::str_squish(.data$sheet)
    ) |>
    dplyr::summarise(
      sheets = paste(unique(.data$sheet), collapse = "; "),
      .by = c("year_end", "footnote_no", "text")
    ) |>
    dplyr::mutate(season = season_label(.data$year_end), .before = 1L)

  known <- dplyr::distinct(trust[c("trust_code", "trust_name")])
  stems <- trust_name_stem(known$trust_name)
  usable <- nchar(stems) >= 8L
  text <- stringr::str_to_lower(notes$text)
  notes$trust_codes <- purrr::map_chr(text, \(t) {
    hit <- usable & stringr::str_detect(t, stringr::fixed(stems))
    paste(sort(unique(known$trust_code[hit])), collapse = "; ")
  })
  notes
}

# Turns The Clatterbridge Cancer Centre NHS Foundation Trust into clatterbridge cancer centre.
trust_name_stem <- function(name) {
  x <- stringr::str_to_lower(stringr::str_squish(name))
  x <- stringr::str_remove(x, "^the ")
  stringr::str_remove(x, " nhs( foundation)? trust$")
}
