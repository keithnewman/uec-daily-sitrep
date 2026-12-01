#' Build the trust dimension table
#'
#' @description
#' `build_trust_dim()` builds one row per trust code, with the seasons it
#' appears in and, for merged trusts, the trust it merged into.
#'
#' @details
#' Mergers can't be parsed reliably from free-text footnotes, so they are kept
#' by hand in `inst/extdata/trust_mergers.csv`, with the footnote that records
#' each one.
#'
#' Multi-value columns (`seasons`) are strings separated by `"; "`.
#'
#' @param trust A table with `season`, `year_end`, `trust_code`, `trust_name`
#'   and `region` columns, such as the `trust` element of
#'   [tidy_sitrep_cells()].
#' @param mergers The trust merger table. Defaults to the one shipped with the
#'   package.
#' @return A tibble.
#' @seealso [tidy_sitrep_cells()], [tidy_sitrep_footnotes()]
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   build_trust_dim(silver$trust)
#' }
build_trust_dim <- function(trust, mergers = trust_mergers()) {
  check_columns(trust, c("season", "year_end", "trust_code", "trust_name", "region"), "trust")
  log_debug("Building the trust dimension from {format_n(nrow(trust))} row{?s}.")
  dplyr::distinct(trust[c("season", "year_end", "trust_code", "trust_name", "region")]) |>
    dplyr::arrange(.data$trust_code, dplyr::desc(.data$year_end), .data$trust_name, .data$region) |>
    dplyr::summarise(
      trust_name = dplyr::first(.data$trust_name),
      region = dplyr::first(.data$region),
      first_season = .data$season[which.min(.data$year_end)],
      last_season = .data$season[which.max(.data$year_end)],
      seasons = paste(sort(unique(.data$season)), collapse = "; "),
      .by = "trust_code"
    ) |>
    dplyr::left_join(
      dplyr::select(
        mergers,
        trust_code = "predecessor_code",
        successor_code = "successor_code",
        merged_on = "effective_date"
      ),
      by = "trust_code"
    )
}
