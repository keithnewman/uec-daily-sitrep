#' Download UEC Daily SitRep workbooks
#'
#' @description
#' Downloads the Excel workbook for each requested season. Files are named by
#' season (e.g. `uec_sitrep_2025-26.xlsx`) because the file names used by NHS
#' England are not stable between years.
#'
#' @details
#' Each file is first downloaded to a temporary name and only renamed once the
#' download succeeds, so a failed download never leaves a truncated workbook.
#'
#' @param year_end Integer vector of season end years (e.g. `2026` for
#'   2025-26). See [get_year_end()].
#' @param dest Directory to save the files in. Created if it doesn't exist.
#' @return A character vector of file paths, one per `year_end`, in the same
#'   order. A season with no published workbook gets `NA` (and a warning from
#'   [get_download_url()]).
#' @export
#' @examples
#' \dontrun{
#' download_sitrep_files(2025:2026, dest = tempdir())
#' }
download_sitrep_files <- function(year_end, dest = tempdir()) {
  if (!is.numeric(year_end) || anyNA(year_end) || any(year_end != round(year_end))) {
    cli::cli_abort("{.var year_end} must be a vector of whole numbers.")
  }
  year_end <- as.integer(year_end)
  urls <- get_download_url(year_end)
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
  tmp <- tempfile(pattern = "download_", tmpdir = dirname(path), fileext = ".part")
  on.exit(unlink(tmp), add = TRUE)
  tryCatch(
    download_file(url, tmp),
    error = function(e) {
      cli::cli_abort(
        c(
          "Failed to download the SitRep workbook for {.var year_end} {.val {year_end}}.",
          "i" = "URL: {.url {url}}",
          "x" = conditionMessage(e)
        ),
        parent = e
      )
    }
  )
  if (!file.rename(tmp, path)) {
    cli::cli_abort("Could not move the download to {.path {path}}.")
  }
  invisible(path)
}

# Thin wrapper so tests can mock the network call.
download_file <- function(url, path) {
  utils::download.file(url, path, mode = "wb", quiet = TRUE)
  invisible(path)
}

sitrep_file_path <- function(year_end, dest) {
  file.path(
    dest,
    sprintf("uec_sitrep_%d-%02d.xlsx", year_end - 1L, year_end %% 100L)
  )
}
