#' Build one season's gold tables
#'
#' @description
#' `build_gold_season()` turns one season of validated silver data into the
#' small, dashboard-shaped tables described by [gold_dictionary()]:
#'
#' * `beds_daily`, `illness_daily` and `ae_daily`: one row per trust per day,
#'   with one integer column per metric of that topic. A season with adult and
#'   paediatric G&A beds but no total (2021-22) gets the total G&A metrics
#'   derived as adult plus paediatric, in every table.
#' * `region_daily`: every metric summed over the trusts in each region, one
#'   row per region per day, with the number of trusts (`n_trusts`). Missing
#'   trust values are left out of the sum; when every trust is missing, the
#'   sum is missing too.
#' * `england_daily`: every metric for the England aggregates as published,
#'   one row per day per aggregate.
#' * `trust_seasons`: the trusts in the season, with their names and regions,
#'   from which [build_trust_dim()] builds the cross-season trust table.
#' * `footnotes`: the season's footnotes, in the order they first appear, with a
#'   `footnote_id` (the printed numbers restart on each sheet).
#'
#' Every table has the columns the dictionary gives, in that order, and is
#' sorted by date (each holds a single season), so the browser can read it
#' efficiently.
#'
#' @param silver One season of the list returned by [tidy_sitrep_cells()],
#'   with elements `trust` and `england`.
#' @param footnotes Footnotes from [tidy_sitrep_footnotes()]. Only the rows for
#'   the season of `silver` are used, so all seasons can be passed.
#' @param dictionary The gold data dictionary.
#' @return A list with the `season` label, `year_end` and `tables`, a named
#'   list of tibbles.
#' @seealso [write_gold_season()], [interrogate_gold()]
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   gold <- build_gold_season(silver, tidy_sitrep_footnotes(bronze$footnotes, silver$trust))
#'   gold$tables$beds_daily
#' }
build_gold_season <- function(silver, footnotes, dictionary = gold_dictionary()) {
  if (!is.list(silver) || !all(c("trust", "england") %in% names(silver))) {
    cli::cli_abort("{.var silver} must be the list returned by {.fn tidy_sitrep_cells}.")
  }
  trust <- silver$trust
  check_columns(
    trust, c("season", "year_end", "date", "region", "trust_code", "trust_name", "metric", "value"),
    "silver$trust"
  )
  check_columns(
    silver$england, c("season", "year_end", "date", "aggregate", "metric", "value"),
    "silver$england"
  )
  check_columns(
    footnotes, c("year_end", "footnote_no", "text", "sheets", "trust_codes"), "footnotes"
  )
  year_end <- unique(trust$year_end)
  if (length(year_end) != 1L) {
    cli::cli_abort(
      "{.var silver} must hold exactly one season, not {length(year_end)}: {.val {year_end}}."
    )
  }
  season <- season_label(year_end)
  log_info("Gold {season}: building the per-season tables.")
  trust <- derive_ga_totals(
    trust, c("season", "year_end", "date", "region", "trust_code", "trust_name")
  )
  england <- derive_ga_totals(silver$england, c("season", "year_end", "date", "aggregate"))

  tables <- gold_tables()
  metric_cols <- \(tbl) dictionary$column[dictionary$table == tbl & dictionary$metric]
  trust_keys <- c("season", "year_end", "date", "trust_code", "region")
  wide <- function(x, id_cols, metrics) {
    x <- x[x$metric %in% metrics, c(id_cols, "metric", "value")]
    tidyr::pivot_wider(x, id_cols = dplyr::all_of(id_cols), names_from = "metric",
                       values_from = "value")
  }

  out <- list()
  # A topic a season doesn't publish (e.g. staff absences before 2026-27) gives a table with
  # no rows.
  for (tbl in gold_trust_tables(tables)) {
    out[[tbl]] <- wide(trust, trust_keys, metric_cols(tbl)) |>
      dplyr::arrange(.data$date, .data$trust_code)
  }

  region_metrics <- metric_cols("region_daily")
  region <- trust[trust$metric %in% region_metrics, ] |>
    dplyr::summarise(
      value = if (all(is.na(.data$value))) NA_real_ else sum(.data$value, na.rm = TRUE),
      .by = c("season", "year_end", "date", "region", "metric")
    )
  n_trusts <- dplyr::summarise(
    trust,
    n_trusts = dplyr::n_distinct(.data$trust_code),
    .by = c("date", "region")
  )
  out$region_daily <- wide(region, c("season", "year_end", "date", "region"), region_metrics) |>
    dplyr::left_join(n_trusts, by = c("date", "region")) |>
    dplyr::arrange(.data$date, .data$region)

  out$england_daily <- wide(
    england, c("season", "year_end", "date", "aggregate"), metric_cols("england_daily")
  ) |>
    dplyr::arrange(.data$date, .data$aggregate)

  out$trust_seasons <- dplyr::distinct(
    trust[c("season", "year_end", "trust_code", "trust_name", "region")]
  ) |>
    dplyr::arrange(.data$trust_code)

  notes <- footnotes[footnotes$year_end == year_end, ]
  # Footnote numbers restart on each sheet, so footnotes are identified by their order.
  out$footnotes <- dplyr::tibble(
    season = rep(season, nrow(notes)),
    year_end = notes$year_end,
    footnote_id = seq_len(nrow(notes)),
    footnote_no = notes$footnote_no,
    text = notes$text,
    sheets = notes$sheets,
    trust_codes = notes$trust_codes
  )

  partitioned <- tables$table[tables$partitioned]
  missing <- setdiff(partitioned, names(out))
  if (length(missing) > 0L) {
    cli::cli_abort("No builder for gold table{?s} {.val {missing}}.")
  }
  tables_out <- purrr::imap(out[partitioned], \(x, tbl) conform_gold(x, tbl, dictionary))
  for (tbl in names(tables_out)) {
    log_debug("Gold {season}: {tbl} has {format_n(nrow(tables_out[[tbl]]))} rows.")
  }
  list(season = season, year_end = as.integer(year_end), tables = tables_out)
}

# Derives the total G&A bed metrics (open, void, occupied) as adult plus paediatric, for a
# season that has both parts but no total (2021-22 has no Total G&A beds sheet), so totals can
# be compared across seasons. A season that publishes a total is left alone. A missing part
# is left out of the sum (e.g. a trust with no paediatric beds); the total is missing only
# when both parts are. `x` is long silver data; `id_cols` identify one row per metric.
derive_ga_totals <- function(x, id_cols) {
  for (measure in c("open", "void", "occupied")) {
    total <- paste0("ga_total_beds_", measure)
    parts <- paste0(c("ga_adult_beds_", "ga_paed_beds_"), measure)
    if (total %in% x$metric || !all(parts %in% x$metric)) next
    derived <- x[x$metric %in% parts, ] |>
      dplyr::summarise(
        value = if (all(is.na(.data$value))) NA_real_ else sum(.data$value, na.rm = TRUE),
        .by = dplyr::all_of(id_cols)
      )
    derived$metric <- total
    x <- dplyr::bind_rows(x, derived)
  }
  x
}
