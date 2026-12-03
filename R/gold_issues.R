#' Find the gold figures that fail the soft data-quality checks
#'
#' @description
#' `find_gold_issues()` lists every row that fails one of the soft (warn only)
#' checks described in [validate_silver()], so the dashboard can flag a figure
#' when it shows it. It reads the gold tables rather than silver, so it covers
#' every season, including those restored from the cache.
#'
#' * `occupied_exceeds_open`: a trust reports more occupied beds than open
#'   beds. `value` is the occupied count and `limit` the open count.
#' * `trust_sum_vs_england`: the sum over trusts differs from the published
#'   England "All Acute Trusts" figure by more than `tolerance`. `value` is the
#'   sum, `limit` the published figure, and `trust_code` and `region` are
#'   missing.
#'
#' In a season whose total G&A beds are derived (2021-22), a failure in the
#' adult or paediatric figures is listed under those metrics only, although the
#' derived total includes them.
#'
#' @param gold A named list of gold tables, as returned by [read_gold()]. It
#'   needs every per-trust table (`beds_daily`, `illness_daily`, `ae_daily`,
#'   `staff_daily`) and `england_daily`.
#' @inheritParams validate_silver
#' @return A tibble with columns `check`, `season`, `date`, `trust_code`,
#'   `region`, `metrics` (the metric columns involved, separated by `"; "`),
#'   `value` and `limit`. It has no rows when nothing fails.
#' @seealso [write_gold_shared()]
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   gold <- build_gold_season(silver, tidy_sitrep_footnotes(bronze$footnotes, silver$trust))
#'   find_gold_issues(gold$tables)
#' }
find_gold_issues <- function(gold, tolerance = 0.02) {
  trust_tables <- gold_trust_tables()
  needed <- c(trust_tables, "england_daily")
  if (!is.list(gold) || !all(needed %in% names(gold))) {
    cli::cli_abort("{.var gold} must hold the tables {.val {needed}}.")
  }
  long <- function(x, keys) {
    tidyr::pivot_longer(
      x, -dplyr::all_of(keys), names_to = "metric", values_to = "value"
    )
  }
  trust_keys <- c("season", "year_end", "date", "trust_code", "region")
  trust <- purrr::map(trust_tables, \(tbl) long(gold[[tbl]], trust_keys)) |>
    purrr::list_rbind()
  england <- long(gold$england_daily, c("season", "year_end", "date", "aggregate"))
  seasons <- dplyr::distinct(trust[c("season", "year_end")])
  regions <- dplyr::distinct(trust[c("year_end", "trust_code", "region")])

  over <- open_occupied_pairs(trust)
  over <- over[which(over$occupied > over$open), ]
  over <- dplyr::left_join(over, regions, by = c("year_end", "trust_code")) |>
    dplyr::left_join(seasons, by = "year_end")
  over <- dplyr::tibble(
    check = rep("occupied_exceeds_open", nrow(over)),
    season = over$season,
    date = over$date,
    trust_code = over$trust_code,
    region = over$region,
    metrics = paste0(over$pair, "_open; ", over$pair, "_occupied", recycle0 = TRUE),
    value = over$occupied,
    limit = over$open
  )

  sums <- trust_sum_vs_england(trust, england, tolerance)
  sums <- sums[which(sums$difference > sums$allowed), ]
  sums <- dplyr::left_join(sums, seasons, by = "year_end")
  sums <- dplyr::tibble(
    check = rep("trust_sum_vs_england", nrow(sums)),
    season = sums$season,
    date = sums$date,
    trust_code = rep(NA_character_, nrow(sums)),
    region = rep(NA_character_, nrow(sums)),
    metrics = sums$metric,
    value = sums$trust_total,
    limit = sums$england
  )

  issues <- dplyr::bind_rows(over, sums) |>
    dplyr::arrange(.data$date, .data$check, .data$trust_code, .data$metrics)
  log_info(
    "Found {nrow(issues)} figure{?s} failing a soft check ({nrow(over)} occupied over open, ",
    "{nrow(sums)} trust sum{?s} off the England total)."
  )
  issues
}
