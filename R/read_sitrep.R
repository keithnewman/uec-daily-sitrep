#' Read a UEC Daily SitRep workbook into bronze (long-format) tables
#'
#' @description
#' The bronze layer reproduces the workbook faithfully, with no interpretation.
#' Every non-empty cell is returned as text, with its sheet, row and column
#' position. Nothing is typed, renamed, forward-filled or dropped, except that
#' the footnotes at the bottom of each sheet are returned in a separate table.
#'
#' * `read_sitrep_sheet()` reads one sheet into a cell table.
#' * `read_sitrep_footnotes()` returns the footnotes of one sheet.
#' * `read_sitrep_workbook()` reads every sheet and returns both tables.
#'
#' @details
#' The cell table has one row per non-empty cell of the table (from Excel row
#' 12 down to the blank row before the footnotes), with columns `source_file`,
#' `year_end`, `sheet`, `row`, `col` and `value`, followed by the workbook
#' metadata `period`, `published` and `revised` from the rows above it. `row`
#' is the Excel row number (the first row of every sheet is blank). The
#' metadata is repeated on every row, and is kept as the text found in the
#' workbook (`published` is a date string in some seasons and an Excel serial
#' number in others).
#'
#' The footnote table has columns `source_file`, `year_end`, `sheet`, `row`,
#' `footnote_no` and `text`.
#'
#' Sheet names are kept exactly as they appear in the workbook, including
#' any stray whitespace. Mapping them to a common set of names is done in the
#' silver layer.
#'
#' @param path Path to a SitRep workbook.
#' @param sheet Sheet name or position.
#' @param year_end Season end year (see [get_year_end()]). If `NULL`, it is
#'   taken from a file name such as `uec_sitrep_2025-26.xlsx`. The season is
#'   always taken from the source file, not from the dates in the data.
#' @return `read_sitrep_sheet()` and `read_sitrep_footnotes()` return a tibble.
#'   `read_sitrep_workbook()` returns a list with elements `cells` and
#'   `footnotes`.
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   read_sitrep_sheet(f, "A&E Closures", year_end = 2025)
#' }
read_sitrep_sheet <- function(path, sheet, year_end = NULL) {
  year_end <- resolve_year_end(path, year_end)
  check_sheet(path, sheet)
  cells_table(read_sheet_parts(path, sheet), path, sheet_name(path, sheet), year_end)
}

#' @rdname read_sitrep_sheet
#' @export
read_sitrep_footnotes <- function(path, sheet, year_end = NULL) {
  year_end <- resolve_year_end(path, year_end)
  check_sheet(path, sheet)
  footnotes_table(read_sheet_parts(path, sheet), path, sheet_name(path, sheet), year_end)
}

#' @rdname read_sitrep_sheet
#' @export
read_sitrep_workbook <- function(path, year_end = NULL) {
  year_end <- resolve_year_end(path, year_end)
  check_sheet(path, 1L)
  start <- Sys.time()
  season <- season_label(year_end)
  sheets <- readxl::excel_sheets(path)
  log_info("Bronze {season}: reading {length(sheets)} sheets from {.file {basename(path)}}.")
  parts <- purrr::map(sheets, \(s) {
    p <- read_sheet_parts(path, s)
    log_debug(
      "Bronze {season}: sheet {.val {s}} has {format_n(length(p$cells$value))} cells and ",
      "{length(p$footnotes$text)} footnote row{?s}."
    )
    p
  })
  out <- list(
    cells = purrr::map2(parts, sheets, \(p, s) cells_table(p, path, s, year_end)) |>
      purrr::list_rbind(),
    footnotes = purrr::map2(parts, sheets, \(p, s) footnotes_table(p, path, s, year_end)) |>
      purrr::list_rbind()
  )
  log_success(
    "Bronze {season}: {format_n(nrow(out$cells))} cells and {nrow(out$footnotes)} ",
    "footnote{?s} in {format_elapsed(start)}."
  )
  out
}

# Internal helpers ------------------------------------------------------------

check_sheet <- function(path, sheet) {
  if (!is.character(path) || length(path) != 1L || !file.exists(path)) {
    cli::cli_abort("{.var path} must be the path to an existing file, not {.val {path}}.")
  }
  if (is.character(sheet) && !sheet %in% readxl::excel_sheets(path)) {
    cli::cli_abort("{.var sheet} {.val {sheet}} is not in {.file {basename(path)}}.")
  }
  invisible(TRUE)
}

# Reads a sheet once and splits it into its three parts. Row numbers are Excel row numbers
# (the sheet's first row is blank, so "Title:" is row 2). The layout of every sheet is:
# metadata in rows 2-11, the table from row 12, then the footnotes (see `find_table_end()`).
# The layout is held in the default arguments, not in package-level objects.
read_sheet_parts <- function(path, sheet, metadata_rows = 2:11, table_first_row = 12L) {
  raw <- readxl::read_excel(
    path,
    sheet = sheet,
    range = readxl::cell_rows(c(1L, NA)),
    col_names = FALSE,
    col_types = "text",
    .name_repair = "minimal"
  )
  if (nrow(raw) < table_first_row) {
    cli::cli_abort("Sheet {.val {sheet_name(path, sheet)}} has no table below its metadata.")
  }
  table <- drop_leading_empty_cols(raw[seq.int(table_first_row, nrow(raw)), , drop = FALSE])
  end <- find_table_end(table, sheet_name(path, sheet))
  keep <- if (is.na(end)) seq_len(nrow(table)) else seq_len(end - 1L)
  notes <- if (is.na(end)) integer() else seq.int(end, nrow(table))
  list(
    metadata = extract_metadata(drop_leading_empty_cols(raw[metadata_rows, , drop = FALSE])),
    cells = long_cells(table[keep, , drop = FALSE], first_row = table_first_row),
    footnotes = list(row = table_first_row + notes - 1L, text = table[[1]][notes])
  )
}

# Each part is aligned on its own first non-empty column. Column A is empty in some sheets
# (e.g. 2023-24 "Neonatal critical care", whose only column A content is a stray character
# in row 1), so `col` counts from the table's first column rather than from Excel column A.
drop_leading_empty_cols <- function(x) {
  filled <- which(colSums(!is.na(x)) > 0L)
  if (length(filled) == 0L) x else x[, seq.int(filled[[1]], ncol(x)), drop = FALSE]
}

# Returns the position (within `table`, the rows from the end of the metadata down) of the
# first row after the trust rows, or `NA` if the table runs to the end of the sheet. Below
# the "Region" header come the England rows, a blank row, then the trusts. The trusts end at
# the next blank row, or at a "Notes:" row or numbered footnote if no blank row separates
# them (as in 2021-22 and 2022-23). A row counts as blank when the table's columns (those
# with a header) are empty: from 2026-27 the row after the England rows holds a column
# counter to the right of the table on some sheets.
find_table_end <- function(table, sheet = "") {
  first <- table[[1]]
  header <- which(stringr::str_detect(first, "Region"))
  if (length(header) == 0L) {
    cli::cli_abort("Can't find the {.val Region} header row in sheet {.val {sheet}}.")
  }
  header <- header[[1]]
  below <- seq_along(first) > header
  headed <- which(!is.na(unlist(table[header, ], use.names = FALSE)))
  blank <- which(below & rowSums(!is.na(table[, headed, drop = FALSE])) == 0L)
  notes <- which(below & stringr::str_detect(first, "^\\s*(Notes:?\\s*$|\\d+\\.)"))
  ends <- c(if (length(blank) >= 2L) blank[[2]], notes)
  if (length(ends) == 0L) NA_integer_ else min(ends)
}

cells_table <- function(parts, path, sheet, year_end) {
  long <- parts$cells
  meta <- parts$metadata
  dplyr::tibble(
    source_file = basename(path),
    year_end = year_end,
    sheet = sheet,
    row = long$row,
    col = long$col,
    value = long$value,
    period = meta[["period"]],
    published = meta[["published"]],
    revised = meta[["revised"]]
  )
}

# Only numbered lines are footnotes; this drops the "Notes:" heading and blank rows.
footnotes_table <- function(parts, path, sheet, year_end) {
  text <- parts$footnotes$text
  numbered <- !is.na(text) & stringr::str_detect(text, "^\\s*\\d+\\.")
  rows <- parts$footnotes$row[numbered]
  text <- text[numbered]
  dplyr::tibble(
    source_file = rep(basename(path), length(rows)),
    year_end = rep(year_end, length(rows)),
    sheet = rep(sheet, length(rows)),
    row = rows,
    footnote_no = stringr::str_match(text, "^\\s*(\\d+)\\.")[, 2],
    text = text
  )
}

sheet_name <- function(path, sheet) {
  if (is.character(sheet)) sheet else readxl::excel_sheets(path)[[sheet]]
}

# The season comes from the file name, because every workbook starts in late
# November, before the 1 December season boundary.
resolve_year_end <- function(path, year_end) {
  if (!is.null(year_end)) {
    if (!is.numeric(year_end) || length(year_end) != 1L || is.na(year_end)) {
      cli::cli_abort("{.var year_end} must be a single whole number.")
    }
    return(as.integer(year_end))
  }
  m <- stringr::str_match(basename(path), "(\\d{4})-(\\d{2})")
  if (is.na(m[1, 1])) {
    cli::cli_abort(c(
      "Can't work out the season from {.file {basename(path)}}.",
      "i" = "Supply {.var year_end}, or name the file like {.file uec_sitrep_2025-26.xlsx}."
    ))
  }
  as.integer(m[1, 2]) + 1L
}

# Melts the cell block into one row per non-empty cell (like `pivot_longer()` with
# `values_drop_na = TRUE`), keyed by position. It goes through a matrix instead of
# `pivot_longer()` because the block is read with `.name_repair = "minimal"`, so its
# columns have empty and duplicate names that tidyr rejects; position is the key here
# anyway. Rows come out in row-major order.
long_cells <- function(raw, first_row) {
  m <- as.matrix(raw)
  idx <- which(!is.na(m), arr.ind = TRUE)
  idx <- idx[order(idx[, "row"], idx[, "col"]), , drop = FALSE]
  list(row = first_row + idx[, "row"] - 1L, col = unname(idx[, "col"]), value = m[idx])
}

# The metadata rows hold "Label:" in column 1 and its value in the first non-empty cell to
# the right (column 2 in most sheets, but not all).
extract_metadata <- function(head_rows) {
  labels <- stringr::str_to_lower(stringr::str_remove(head_rows[[1]], ":\\s*$"))
  pick <- function(label) {
    i <- which(labels == label)
    if (length(i) == 0L || ncol(head_rows) < 2L) {
      return(NA_character_)
    }
    values <- unlist(head_rows[i[[1]], -1L], use.names = FALSE)
    values <- values[!is.na(values)]
    if (length(values) == 0L) NA_character_ else values[[1]]
  }
  c(period = pick("period"), published = pick("published"), revised = pick("revised"))
}
