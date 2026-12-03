#' Tidy bronze SitRep cells into silver (typed, long-format) tables
#'
#' @description
#' The silver layer turns the bronze cell table from [read_sitrep_workbook()]
#' into tidy, typed data with one row per trust, day and metric.
#'
#' For each sheet, the header row (the row whose first column contains
#' "Region") and the Region, Code and Name columns are found from their
#' labels, not from fixed positions. Every column to the right of Name holds
#' data:
#'
#' * On multi-metric sheets the metric label is in the header row, and the
#'   date (an Excel serial number) is in the row above it, over the first
#'   column of each block only. The date is filled forward across the block.
#' * On single-metric sheets (A&E Closures and A&E Diverts) the header row
#'   holds the dates and the metric comes from the sheet name.
#'
#' Metric names come from the sheet name and the header label, looked up in
#' `inst/extdata/metric_lookup.csv` (the variable codes in the workbook are
#' wrong on several sheets, so they are not used). Labels are matched ignoring
#' case and spacing, and a metric whose label changed between seasons has a
#' row for each label. A sheet and label that are not in the lookup are an
#' error, so a change in the workbook layout can't pass unnoticed.
#'
#' The table is the cells in a header column (to the right of Name) and a
#' named row (below the header). A value in a header column of an unnamed row,
#' or in a named row outside the header columns, is an error. Cells outside
#' both are dropped: from 2026-27 some sheets have a column counter to the
#' right of the table, in the row between the England rows and the trusts.
#'
#' Values of `"-"` become `NA`. Empty cells have no row at all. Any other value
#' that is not a number is an error. Trust codes lose any footnote marker
#' (`RA4*` becomes `RA4`).
#'
#' @param cells A bronze cell table, as returned in the `cells` element of
#'   [read_sitrep_workbook()], for one or more seasons.
#' @param lookup The metric lookup table. Defaults to the one shipped with the
#'   package.
#' @return A list of two tibbles:
#'   * `trust`: one row per trust, day and metric, with columns `season`
#'     (e.g. `"2025-26"`), `year_end`, `date`, `region`, `trust_code`,
#'     `trust_name`, `sheet`, `metric` and `value`.
#'   * `england`: the England aggregate rows, kept apart so they can't be
#'     double-counted. Columns `season`, `year_end`, `date`, `aggregate`
#'     (`"all_acute_trusts"` or `"type_1_acute_trusts"`), `sheet`, `metric` and
#'     `value`.
#'
#'   `value` is a double, because the source has no integer guarantee;
#'   [validate_silver()] checks that every value is a whole number.
#' @seealso [validate_silver()], [build_trust_dim()]
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   cells <- read_sitrep_sheet(f, "Flu", year_end = 2025)
#'   silver <- tidy_sitrep_cells(cells)
#'   head(silver$trust)
#' }
tidy_sitrep_cells <- function(cells, lookup = metric_lookup()) {
  check_columns(cells, c("year_end", "sheet", "row", "col", "value"), "cells")
  start <- Sys.time()
  seasons <- season_label(sort(unique(cells$year_end)))
  groups <- split(cells, list(cells$year_end, cells$sheet), drop = TRUE)
  log_info("Silver {seasons}: tidying {length(groups)} sheet{?s}.")
  parts <- purrr::map(groups, \(x) {
    part <- tidy_sheet(x, lookup)
    log_debug(
      "Silver {season_label(x$year_end[[1]])}: sheet {.val {x$sheet[[1]]}} gave ",
      "{format_n(nrow(part$trust))} trust and {format_n(nrow(part$england))} England rows."
    )
    part
  })
  trust <- purrr::map(parts, "trust") |> purrr::list_rbind()
  england <- purrr::map(parts, "england") |> purrr::list_rbind()
  log_success(
    "Silver {seasons}: {format_n(nrow(trust))} trust and {format_n(nrow(england))} England ",
    "rows in {format_elapsed(start)}."
  )
  list(
    trust = dplyr::arrange(trust, .data$year_end, .data$date, .data$trust_code, .data$metric),
    england = dplyr::arrange(england, .data$year_end, .data$date, .data$aggregate, .data$metric)
  )
}

# One sheet of one season.
tidy_sheet <- function(x, lookup) {
  sheet <- stringr::str_squish(x$sheet[[1]])
  year_end <- as.integer(x$year_end[[1]])
  where <- paste0("sheet {.val ", sheet, "} of season {.val ", season_label(year_end), "}")

  col1 <- x[x$col == 1L, ]
  header_row <- col1$row[!is.na(col1$value) & stringr::str_detect(col1$value, "Region")]
  if (length(header_row) == 0L) {
    cli::cli_abort(paste("Can't find the {.val Region} header row in", where, "."))
  }
  header_row <- header_row[[1]]
  header <- x[x$row == header_row, ]
  find_col <- function(pattern) {
    i <- header$col[stringr::str_detect(header$value, pattern)]
    if (length(i) != 1L) {
      cli::cli_abort(
        paste("Expected one {.val {pattern}} column in", where, ", found {length(i)}.")
      )
    }
    i
  }
  region_col <- find_col("Region")
  code_col <- find_col("^Code$")
  name_col <- find_col("^Name$")

  columns <- sheet_columns(x, header, header_row, name_col, sheet, lookup, where)

  body <- x[x$row > header_row, ]
  rows <- sort(unique(body$row))
  pick <- function(col) {
    v <- body[body$col == col, ]
    stringr::str_squish(v$value[match(rows, v$row)])
  }
  ids <- dplyr::tibble(
    row = rows,
    region = pick(region_col),
    trust_code = stringr::str_remove(pick(code_col), "\\*+$"),
    trust_name = pick(name_col)
  )

  vals <- body[body$col > name_col, c("row", "col", "value")]
  in_cols <- vals$col %in% columns$col
  in_rows <- vals$row %in% ids$row[!is.na(ids$trust_name)]
  outside <- !in_cols & !in_rows
  if (any(outside)) {
    log_debug(
      "Silver: dropping {sum(outside)} cell{?s} outside the table in ", cli_escape(where), ", ",
      "row{?s} {unique(vals$row[outside])}."
    )
    vals <- vals[!outside, ]
    in_cols <- in_cols[!outside]
    in_rows <- in_rows[!outside]
  }
  stray <- unique(vals$col[!in_cols])
  if (length(stray) > 0L) {
    cli::cli_abort(paste("{length(stray)} data column{?s} {stray} of", where, "has no header."))
  }
  unnamed <- unique(vals$row[!in_rows])
  if (length(unnamed) > 0L) {
    cli::cli_abort(
      paste("{length(unnamed)} data row{?s} {unnamed} of", where, "has no trust name.")
    )
  }

  long <- vals |>
    dplyr::inner_join(columns, by = "col") |>
    dplyr::inner_join(ids, by = "row") |>
    dplyr::mutate(value = parse_value(.data$value, where))

  is_england <- stringr::str_detect(long$trust_name, "^ENGLAND")
  base <- dplyr::tibble(season = season_label(year_end), year_end = year_end)
  trust <- dplyr::bind_cols(
    base[rep(1L, sum(!is_england)), ],
    long[!is_england, c("date", "region", "trust_code", "trust_name", "sheet", "metric", "value")]
  )
  eng <- long[is_england, ]
  england <- dplyr::bind_cols(
    base[rep(1L, nrow(eng)), ],
    dplyr::tibble(date = eng$date, aggregate = england_aggregate(eng$trust_name)),
    eng[, c("sheet", "metric", "value")]
  )
  list(trust = trust, england = england)
}

# One row per data column, with its date, metric and standard sheet name.
sheet_columns <- function(x, header, header_row, name_col, sheet, lookup, where) {
  labels <- header[header$col > name_col, c("col", "value")]
  labels <- labels[order(labels$col), ]
  single <- all(stringr::str_detect(labels$value, "^\\d+(\\.0+)?$"))
  if (single) {
    columns <- dplyr::tibble(col = labels$col, date = labels$value, label = "", label_raw = "")
  } else {
    dates <- x[x$row == header_row - 1L & x$col > name_col, c("col", "value")]
    columns <- dplyr::tibble(
      col = labels$col, label = normalise_label(labels$value), label_raw = labels$value
    ) |>
      dplyr::left_join(dplyr::rename(dates, date = "value"), by = "col") |>
      tidyr::fill("date", .direction = "down")
  }
  columns$date <- excel_date(columns$date)
  if (anyNA(columns$date)) {
    cli::cli_abort(paste("Can't find a date for every data column in", where, "."))
  }

  lookup <- dplyr::mutate(lookup, label = normalise_label(.data$label)) |>
    dplyr::distinct(.data$sheet, .data$label, .data$sheet_std, .data$metric)
  columns$sheet_raw <- sheet
  columns <- dplyr::left_join(
    columns,
    dplyr::select(lookup, sheet_raw = "sheet", "label", sheet = "sheet_std", "metric"),
    by = c("sheet_raw", "label")
  )
  unknown <- unique(columns$label_raw[is.na(columns$metric)])
  if (length(unknown) > 0L) {
    unknown[unknown == ""] <- "(no label: single-metric sheet)"
    cli::cli_abort(c(
      paste("{cli::qty(unknown)}Unknown metric label{?s} in", where, ": {.val {unknown}}."),
      "i" = paste(
        "Add {cli::qty(unknown)}{?it/them} to",
        "{.file inst/extdata/metric_lookup.csv}."
      )
    ))
  }
  columns[, c("col", "date", "sheet", "metric")]
}
