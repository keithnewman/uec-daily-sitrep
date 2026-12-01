#' Download UEC Daily SitRep workbooks
#'
#' @description
#' Downloads the Excel workbook for each requested season. Files are named by
#' season (e.g. `uec_sitrep_2025-26.xlsx`) because the file names used by NHS
#' England are not stable between years.
#'
#' @details
#' Each file is first downloaded to a temporary name and only renamed once the
#' download succeeds, so a failed download never leaves a truncated workbook. A
#' download that fails, or that isn't an Excel workbook (e.g. an error page),
#' is tried twice more, after 5 and then 10 seconds.
#'
#' @param year_end Integer vector of season end years (e.g. `2026` for
#'   2025-26). See [get_year_end()].
#' @param dest Directory to save the files in. Created if it doesn't exist.
#' @param url The workbook URL for each `year_end`, `NA` for a season with no
#'   published workbook. Found with [get_download_url()] by default; pass it
#'   when it is already known, to save requests to the NHS England website.
#' @return A character vector of file paths, one per `year_end`, in the same
#'   order. A season with no published workbook gets `NA` (and a warning from
#'   [get_download_url()]).
#' @export
#' @examples
#' \dontrun{
#' download_sitrep_files(2025:2026, dest = tempdir())
#' }
download_sitrep_files <- function(year_end, dest = tempdir(), url = NULL) {
  if (!is.numeric(year_end) || anyNA(year_end) || any(year_end != round(year_end))) {
    cli::cli_abort("{.var year_end} must be a vector of whole numbers.")
  }
  year_end <- as.integer(year_end)
  if (is.null(url)) {
    urls <- get_download_url(year_end)
  } else if (!is.character(url) || length(url) != length(year_end)) {
    cli::cli_abort("{.var url} must be a character vector the same length as {.var year_end}.")
  } else {
    urls <- url
  }
  paths <- sitrep_file_path(year_end, dest)
  paths[is.na(urls)] <- NA_character_

  dir.create(dest, recursive = TRUE, showWarnings = FALSE)
  old_timeout <- options(timeout = max(300, getOption("timeout")))
  on.exit(options(old_timeout), add = TRUE)

  for (i in which(!is.na(urls))) {
    download_one(urls[[i]], paths[[i]], year_end[[i]])
  }
  paths
}

download_one <- function(url, path, year_end) {
  season <- season_label(year_end)
  log_info("Downloading the {season} workbook from {.url {url}}.")
  start <- Sys.time()
  tmp <- tempfile(pattern = "download_", tmpdir = dirname(path), fileext = ".part")
  on.exit(unlink(tmp), add = TRUE)
  log_debug("Downloading to {.path {tmp}}.")
  result <- with_retries(
    \() download_attempt(url, tmp),
    what = cli::format_inline("the {season} workbook")
  )
  if (!is.null(result$problem)) {
    cli::cli_abort(c(
      "Failed to download the SitRep workbook for {.var year_end} {.val {year_end}}.",
      "i" = "URL: {.url {url}}",
      "x" = "{result$problem}"
    ))
  }
  if (!file.rename(tmp, path)) {
    cli::cli_abort("Could not move the download to {.path {path}}.")
  }
  size <- format_size(file.size(path))
  took <- format_elapsed(start)
  log_success("Downloaded the {season} workbook ({size}) to {.path {path}} in {took}.")
  invisible(path)
}

# One try at a download. An .xlsx file is a zip archive, so anything else (such as an HTML
# error page served with status 200) is a failed download.
download_attempt <- function(url, path) {
  unlink(path)
  err <- tryCatch({
    download_file(url, path)
    NULL
  }, error = identity)
  if (!is.null(err)) {
    return(list(problem = conditionMessage(err)))
  }
  if (!is_zip_file(path)) {
    size <- if (file.exists(path)) file.size(path) else 0
    return(list(problem = sprintf("the file isn't an Excel workbook (%s)", format_size(size))))
  }
  list()
}

is_zip_file <- function(path) {
  if (!file.exists(path)) {
    return(FALSE)
  }
  con <- file(path, "rb")
  on.exit(close(con), add = TRUE)
  identical(readBin(con, "raw", 4L), as.raw(c(0x50, 0x4b, 0x03, 0x04)))
}

# Thin wrapper so tests can mock the network call.
download_file <- function(url, path) {
  utils::download.file(url, path, mode = "wb", quiet = TRUE)
  invisible(path)
}

sitrep_file_path <- function(year_end, dest) {
  file.path(dest, paste0("uec_sitrep_", season_label(year_end), ".xlsx"))
}
