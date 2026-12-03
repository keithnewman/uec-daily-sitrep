#' Workbook periods and published dates
#'
#' @description
#' `sitrep_periods()` gives one row per season with the period the workbook
#' covers and its published date.
#'
#' @param cells A bronze cell table, as returned in the `cells` element of
#'   [read_sitrep_workbook()].
#' @return A tibble with one row per season.
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   sitrep_periods(bronze$cells)
#' }
sitrep_periods <- function(cells) {
  check_columns(cells, c("year_end", "period", "published"), "cells")
  info <- dplyr::distinct(cells[c("year_end", "period", "published")])
  info <- info[!is.na(info$period), ]
  if (anyDuplicated(info$year_end)) {
    dup <- unique(info$year_end[duplicated(info$year_end)])
    cli::cli_warn(c(
      "Sheets disagree on the period or published date for {.var year_end} {.val {dup}}.",
      "i" = "Using the first."
    ))
    info <- info[!duplicated(info$year_end), ]
  }
  ends <- stringr::str_split_fixed(info$period, "\\s+-\\s+", 2L)
  out <- dplyr::tibble(
    season = season_label(info$year_end),
    year_end = info$year_end,
    period_start = parse_text_date(ends[, 1]),
    period_end = parse_text_date(ends[, 2]),
    published = parse_published(info$published)
  )
  bad <- is.na(out$period_start) | is.na(out$period_end)
  if (any(bad)) {
    cli::cli_abort("Can't parse the period {.val {info$period[bad]}}.")
  }
  for (i in seq_len(nrow(out))) {
    log_debug(
      "Season {out$season[[i]]} runs from {out$period_start[[i]]} to {out$period_end[[i]]}, ",
      "published {out$published[[i]]}."
    )
  }
  dplyr::arrange(out, .data$year_end)
}

# Month names in the workbooks are English, whatever the local language.
parse_text_date <- function(x) {
  as.Date(lubridate::parse_date_time(x, "dmY", locale = "C", quiet = TRUE))
}

# "07 April 2022" in most seasons, an Excel serial such as "45387" in 2023-24.
parse_published <- function(x) {
  serial <- !is.na(x) & stringr::str_detect(x, "^\\d+$")
  out <- parse_text_date(ifelse(serial, NA_character_, x))
  out[serial] <- excel_date(x[serial])
  out
}
