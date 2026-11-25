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
#' wrong on several sheets, so they are not used). A sheet and label that are
#' not in the lookup are an error, so a change in the workbook layout can't
#' pass unnoticed.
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
  groups <- split(cells, list(cells$year_end, cells$sheet), drop = TRUE)
  parts <- purrr::map(groups, \(x) tidy_sheet(x, lookup))
  trust <- purrr::map(parts, "trust") |> purrr::list_rbind()
  england <- purrr::map(parts, "england") |> purrr::list_rbind()
  list(
    trust = dplyr::arrange(trust, .data$year_end, .data$date, .data$trust_code, .data$metric),
    england = dplyr::arrange(england, .data$year_end, .data$date, .data$aggregate, .data$metric)
  )
}

#' Silver footnotes, workbook periods and trust dimension
#'
#' @description
#' * `tidy_sitrep_footnotes()` collapses the bronze footnotes (repeated on
#'   every sheet) to one row per season and footnote, and links each one to
#'   the trusts it mentions.
#' * `sitrep_periods()` gives one row per season with the period the workbook
#'   covers and its published date.
#' * `build_trust_dim()` builds the trust dimension table: one row per trust
#'   code, with the seasons it appears in and, for merged trusts, the trust it
#'   merged into.
#'
#' @details
#' A footnote is linked to a trust when the trust's name, without "The" and
#' the "NHS Trust" or "NHS Foundation Trust" suffix, appears in the footnote
#' text. This copes with small differences such as "University Hospital" in
#' the data and "University Hospitals" in a footnote.
#'
#' Mergers can't be parsed reliably from free-text footnotes, so they are kept
#' by hand in `inst/extdata/trust_mergers.csv`, with the footnote that records
#' each one.
#'
#' Multi-value columns (`sheets`, `trust_codes`, `seasons`) are strings
#' separated by `"; "`.
#'
#' @param footnotes A bronze footnote table, as returned in the `footnotes`
#'   element of [read_sitrep_workbook()].
#' @param trust A table with `trust_code` and `trust_name` columns, such as the
#'   `trust` element of [tidy_sitrep_cells()]. Every name a trust has had is
#'   used for matching.
#' @param cells A bronze cell table.
#' @param mergers The trust merger table. Defaults to the one shipped with the
#'   package.
#' @return A tibble.
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   build_trust_dim(silver$trust)
#'   tidy_sitrep_footnotes(bronze$footnotes, silver$trust)
#'   sitrep_periods(bronze$cells)
#' }
tidy_sitrep_footnotes <- function(footnotes, trust) {
  check_columns(footnotes, c("year_end", "sheet", "footnote_no", "text"), "footnotes")
  check_columns(trust, c("trust_code", "trust_name"), "trust")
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

#' @rdname tidy_sitrep_footnotes
#' @export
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
  dplyr::arrange(out, .data$year_end)
}

#' @rdname tidy_sitrep_footnotes
#' @export
build_trust_dim <- function(trust, mergers = trust_mergers()) {
  check_columns(trust, c("season", "year_end", "trust_code", "trust_name", "region"), "trust")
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

# Lookup tables ----------------------------------------------------------------

metric_lookup <- function() {
  read_extdata_csv("metric_lookup.csv")
}

trust_mergers <- function() {
  out <- read_extdata_csv("trust_mergers.csv")
  out$effective_date <- as.Date(out$effective_date)
  out
}

read_extdata_csv <- function(file) {
  path <- system.file("extdata", file, package = "uec.daily.sitrep")
  if (!nzchar(path)) {
    cli::cli_abort("Can't find {.file {file}} in the {.pkg uec.daily.sitrep} package.")
  }
  out <- utils::read.csv(
    path,
    colClasses = "character", na.strings = character(), encoding = "UTF-8"
  )
  dplyr::as_tibble(out)
}

# Internal helpers -------------------------------------------------------------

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
  stray <- setdiff(unique(vals$col), columns$col)
  if (length(stray) > 0L) {
    cli::cli_abort(paste("{length(stray)} data column{?s} {stray} of", where, "has no header."))
  }
  unnamed <- setdiff(unique(vals$row), ids$row[!is.na(ids$trust_name)])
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
    columns <- dplyr::tibble(col = labels$col, date = labels$value, label = "")
  } else {
    dates <- x[x$row == header_row - 1L & x$col > name_col, c("col", "value")]
    columns <- dplyr::tibble(col = labels$col, label = normalise_label(labels$value)) |>
      dplyr::left_join(dplyr::rename(dates, date = "value"), by = "col") |>
      tidyr::fill("date", .direction = "down")
  }
  columns$date <- excel_date(columns$date)
  if (anyNA(columns$date)) {
    cli::cli_abort(paste("Can't find a date for every data column in", where, "."))
  }

  lookup <- dplyr::mutate(lookup, label = normalise_label(.data$label))
  columns$sheet_raw <- sheet
  columns <- dplyr::left_join(
    columns,
    dplyr::select(lookup, sheet_raw = "sheet", "label", sheet = "sheet_std", "metric"),
    by = c("sheet_raw", "label")
  )
  unknown <- unique(columns$label[is.na(columns$metric)])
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

normalise_label <- function(x) {
  x <- stringr::str_replace_all(x, "[\u201c\u201d]", "\"")
  x <- stringr::str_replace_all(x, "[\u2018\u2019]", "'")
  stringr::str_squish(x)
}

excel_date <- function(x) {
  as.Date(suppressWarnings(as.numeric(x)), origin = "1899-12-30")
}

parse_value <- function(x, where) {
  x <- stringr::str_trim(x)
  x[x == "-"] <- NA_character_
  num <- suppressWarnings(as.numeric(x))
  bad <- unique(x[!is.na(x) & is.na(num)])
  if (length(bad) > 0L) {
    cli::cli_abort(
      paste("{length(bad)} non-numeric value{?s} in", where, ": {.val {utils::head(bad, 5)}}.")
    )
  }
  num
}

# Turns ENGLAND (All Acute Trusts) into all_acute_trusts.
england_aggregate <- function(name) {
  x <- stringr::str_remove_all(name, "^ENGLAND\\s*\\(?|\\)\\s*$")
  x <- stringr::str_replace_all(stringr::str_to_lower(stringr::str_trim(x)), "[^a-z0-9]+", "_")
  x[x == ""] <- "england"
  x
}

# Turns The Clatterbridge Cancer Centre NHS Foundation Trust into clatterbridge cancer centre.
trust_name_stem <- function(name) {
  x <- stringr::str_to_lower(stringr::str_squish(name))
  x <- stringr::str_remove(x, "^the ")
  stringr::str_remove(x, " nhs( foundation)? trust$")
}

season_label <- function(year_end) {
  sprintf("%d-%02d", as.integer(year_end) - 1L, as.integer(year_end) %% 100L)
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

check_columns <- function(x, cols, arg) {
  missing <- setdiff(cols, names(x))
  if (!is.data.frame(x) || length(missing) > 0L) {
    cli::cli_abort(
      "{.var {arg}} must be a data frame with {length(missing)} column{?s} {.val {missing}}."
    )
  }
  invisible(TRUE)
}
