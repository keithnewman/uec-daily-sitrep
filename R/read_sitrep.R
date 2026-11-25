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
  meta <- read_metadata_block(path, sheet)
  cells <- read_cell_block(path, sheet)
  long <- long_cells(cells$raw, first_row = cells$first_row)

  dplyr::tibble(
    source_file = basename(path),
    year_end = year_end,
    sheet = sheet_name(path, sheet),
    row = long$row,
    col = long$col,
    value = long$value,
    period = meta[["period"]],
    published = meta[["published"]],
    revised = meta[["revised"]]
  )
}

#' @rdname read_sitrep_sheet
#' @export
read_sitrep_footnotes <- function(path, sheet, year_end = NULL) {
  year_end <- resolve_year_end(path, year_end)
  check_sheet(path, sheet)
  notes <- read_footnote_block(path, sheet, read_cell_block(path, sheet))
  text <- notes$text
  numbered <- !is.na(text) & stringr::str_detect(text, "^\\s*\\d+\\.")
  rows <- notes$row[numbered]
  text <- text[numbered]
  dplyr::tibble(
    source_file = rep(basename(path), length(rows)),
    year_end = rep(year_end, length(rows)),
    sheet = rep(sheet_name(path, sheet), length(rows)),
    row = rows,
    footnote_no = stringr::str_match(text, "^\\s*(\\d+)\\.")[, 2],
    text = text
  )
}

#' @rdname read_sitrep_sheet
#' @export
read_sitrep_workbook <- function(path, year_end = NULL) {
  year_end <- resolve_year_end(path, year_end)
  sheets <- readxl::excel_sheets(path)
  list(
    cells = purrr::map(sheets, \(s) read_sitrep_sheet(path, s, year_end)) |>
      purrr::list_rbind(),
    footnotes = purrr::map(sheets, \(s) read_sitrep_footnotes(path, s, year_end)) |>
      purrr::list_rbind()
  )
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

# Row numbers are Excel row numbers (the sheet's first row is blank, so "Title:" is row 2).
# The layout of every sheet is: metadata in rows 1-11, the table from row 12, and below the
# table a blank row followed by the footnotes. `NA` as `last` reads to the end of the sheet.
# The layout is held in the default arguments of the readers below, not in package-level objects.
read_block <- function(path, sheet, first, last = NA_integer_) {
  readxl::read_excel(
    path,
    sheet = sheet,
    range = readxl::cell_rows(c(first, last)),
    col_names = FALSE,
    col_types = "text",
    .name_repair = "minimal"
  )
}

# Read 1: the metadata rows at the top.
read_metadata_block <- function(path, sheet, metadata_rows = c(1L, 11L)) {
  extract_metadata(read_block(path, sheet, metadata_rows[[1]], metadata_rows[[2]]))
}

# Read 2: the table, from the row after the metadata. readxl can't stop at a blank row, so
# the block is cut at the blank row that follows the trust rows (the first blank row after
# the one that separates the England aggregates from the trusts, below the "Region" header).
# `end_row` is that blank row, or `NA` if the table runs to the end of the sheet.
read_cell_block <- function(path, sheet, table_first_row = 12L) {
  raw <- read_block(path, sheet, table_first_row)
  blank <- which(rowSums(!is.na(raw)) == 0L)
  header <- which(stringr::str_detect(raw[[1]], "Region"))
  if (length(header) == 0L) {
    cli::cli_abort("Can't find the {.val Region} header row in sheet {.val {sheet}}.")
  }
  blank <- blank[blank > header[[1]]]
  end <- if (length(blank) >= 2L) blank[[2]] else NA_integer_
  keep <- if (is.na(end)) seq_len(nrow(raw)) else seq_len(end - 1L)
  list(
    raw = raw[keep, , drop = FALSE],
    first_row = table_first_row,
    end_row = if (is.na(end)) NA_integer_ else table_first_row + end - 1L
  )
}

# Read 3: the footnotes, from the row after the blank line that ends the table. Skipped if
# the table has no blank line at its end (e.g. the 2025-26 workbook has no footnotes).
read_footnote_block <- function(path, sheet, cells) {
  if (is.na(cells$end_row)) {
    return(list(row = integer(), text = character()))
  }
  first <- cells$end_row + 1L
  raw <- read_block(path, sheet, first)
  if (nrow(raw) == 0L) {
    return(list(row = integer(), text = character()))
  }
  list(row = first + seq_len(nrow(raw)) - 1L, text = raw[[1]])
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
