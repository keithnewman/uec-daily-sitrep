#' Run the data pipeline
#'
#' @description
#' `run_pipeline()` runs the `targets` pipeline shipped with the package
#' (`system.file("_targets.R", package = "uec.daily.sitrep")`). It is the
#' single entry point used both locally and in GitHub Actions. The pipeline
#' downloads the workbooks it needs, builds the bronze, silver and gold layers,
#' validates them and writes, under `output_dir`:
#'
#' * `raw/`: the downloaded workbooks;
#' * `gold/`: the gold Parquet files and `manifest.json`;
#' * `reports/`: the silver and gold validation reports.
#'
#' The pipeline runs in a separate R process that loads the *installed*
#' package, so install it (e.g. with `devtools::install()`) after changing the
#' code.
#'
#' @param store The `targets` data store. A persistent local store lets
#'   `targets` skip unchanged work between runs; in GitHub Actions it starts
#'   empty, and `cache` does that job instead.
#' @param output_dir Directory for the pipeline's files, relative to the
#'   working directory.
#' @param cache Where to restore frozen seasons' gold files from: the URL of
#'   the published gold directory, or a local directory. See
#'   [plan_gold_seasons()]. `NULL` builds every season from source.
#' @param rebuild_all If `TRUE`, ignore `cache` and build every season from
#'   source. Use it when NHS England republishes a past season.
#' @param log_level How much progress to log: `"debug"`, `"info"`,
#'   `"success"`, `"warn"`, `"error"` or `"off"`. Defaults to the current level
#'   (see [pipeline_log_level()]), which is `"info"` unless set with the option
#'   `uec.daily.sitrep.log_level` or the environment variable `UEC_LOG_LEVEL`.
#' @param ... Passed on to [targets::tar_make()], e.g. `reporter`.
#' @return The path of the gold `manifest.json`, invisibly.
#' @seealso [plan_gold_seasons()]
#' @export
#' @examples
#' \dontrun{
#' run_pipeline()
#' run_pipeline(cache = "https://keithnewman.github.io/uec-daily-sitrep/data")
#' run_pipeline(log_level = "debug")
#' }
run_pipeline <- function(store = "_targets", output_dir = "pipeline-data", cache = NULL,
                         rebuild_all = FALSE, log_level = pipeline_log_level(), ...) {
  check_dir(output_dir)
  if (!is.null(cache) && !rlang::is_string(cache)) {
    cli::cli_abort("{.var cache} must be {.val NULL} or a single URL or directory.")
  }
  if (!rlang::is_bool(rebuild_all)) {
    cli::cli_abort("{.var rebuild_all} must be {.val TRUE} or {.val FALSE}.")
  }
  log_level <- check_log_level(log_level)
  script <- system.file("_targets.R", package = "uec.daily.sitrep")
  if (!nzchar(script)) {
    cli::cli_abort(c(
      "Can't find the pipeline script.",
      "i" = "Install the package first, e.g. with {.code devtools::install()}."
    ))
  }
  # _targets.R runs in a separate process, which inherits these variables.
  vars <- c(
    UEC_DATA_DIR = output_dir,
    UEC_CACHE = cache %||% "",
    UEC_REBUILD_ALL = if (rebuild_all) "true" else "false",
    UEC_LOG_LEVEL = log_level
  )
  old <- Sys.getenv(names(vars), unset = NA, names = TRUE)
  old_opt <- options(uec.daily.sitrep.log_level = log_level)
  on.exit({
    Sys.unsetenv(names(old)[is.na(old)])
    if (any(!is.na(old))) do.call(Sys.setenv, as.list(old[!is.na(old)]))
    options(old_opt)
  }, add = TRUE)
  do.call(Sys.setenv, as.list(vars))

  cache_text <- if (is.null(cache) || !nzchar(cache)) "none" else cache
  log_info(
    "Running the pipeline into {.path {output_dir}} ",
    "(cache: {cache_text}; rebuild all: {rebuild_all}; log level: {log_level})."
  )
  log_debug("Pipeline script {.file {script}}, store {.path {store}}.")
  start <- Sys.time()
  withCallingHandlers(
    targets::tar_make(script = script, store = store, ...),
    error = function(e) log_error("The pipeline failed after {format_elapsed(start)}.")
  )
  manifest <- file.path(output_dir, "gold", "manifest.json")
  log_success("The pipeline finished in {format_elapsed(start)}. Manifest: {.file {manifest}}.")
  invisible(manifest)
}

#' @describeIn run_pipeline The settings the pipeline script reads from the
#'   environment variables `run_pipeline()` sets: `UEC_DATA_DIR`, `UEC_CACHE`
#'   and `UEC_REBUILD_ALL`. (`UEC_LOG_LEVEL` is read by
#'   [pipeline_log_level()].) The defaults (no cache, output to
#'   `pipeline-data/`) apply when the script is run directly with
#'   [targets::tar_make()].
#' @export
pipeline_settings <- function() {
  data_dir <- Sys.getenv("UEC_DATA_DIR", "pipeline-data")
  list(
    data_dir = data_dir,
    gold_dir = file.path(data_dir, "gold"),
    raw_dir = file.path(data_dir, "raw"),
    reports_dir = file.path(data_dir, "reports"),
    cache = Sys.getenv("UEC_CACHE"),
    rebuild_all = identical(tolower(Sys.getenv("UEC_REBUILD_ALL")), "true")
  )
}

#' Pipeline helpers for seasons
#'
#' @description
#' Small steps used by the pipeline script:
#'
#' * `available_seasons()` keeps the seasons whose workbook NHS England has
#'   published, i.e. whose `url` isn't `NA` (others are warned about by
#'   [get_download_url()]). It stops if none is, because then there is nothing
#'   to build.
#' * `gold_manifest_seasons()` combines the season details for
#'   [write_gold_manifest()]: reused seasons keep their cached details
#'   (including when they were built), and built seasons take theirs from the
#'   workbook.
#'
#' @param year_end Integer vector of season end years.
#' @param url The workbook URL for each `year_end`, from [get_download_url()]
#'   (the default).
#' @param plan The plan from [plan_gold_seasons()].
#' @param periods Built seasons' periods, from [sitrep_periods()].
#' @param source_url The workbook URL of each season in `year_end`.
#' @return
#' * `available_seasons()`: the published subset of `year_end`.
#' * `gold_manifest_seasons()`: a tibble with one row per season, as
#'   [write_gold_manifest()] wants.
#' @export
available_seasons <- function(year_end, url = get_download_url(year_end)) {
  if (length(year_end) == 0L) {
    log_info("No seasons to build: every season is restored from the cache.")
    return(year_end)
  }
  if (length(url) != length(year_end)) {
    cli::cli_abort("{.var url} must have one element per {.var year_end}.")
  }
  published <- year_end[!is.na(url)]
  if (length(published) == 0L) {
    cli::cli_abort(c(
      "None of the seasons to build has a published workbook: {.val {season_label(year_end)}}.",
      "i" = paste(
        "Check the NHS England statistics pages, and the link pattern in",
        "{.fn get_download_url}."
      )
    ))
  }
  skipped <- setdiff(year_end, published)
  if (length(skipped) > 0L) {
    log_warn("Skipping unpublished season{?s} {.val {season_label(skipped)}}.")
  }
  log_success("Published season{?s} to build: {.val {season_label(published)}}.")
  published
}

#' @rdname available_seasons
#' @export
gold_manifest_seasons <- function(plan, periods, year_end, source_url) {
  check_columns(plan, c("season", "year_end", "action"), "plan")
  check_columns(periods, c("season", "year_end", "period_start", "period_end", "published"),
                "periods")
  cols <- c("season", "year_end", "period_start", "period_end", "published", "source_url",
            "built_at")
  built <- dplyr::left_join(
    periods,
    dplyr::tibble(year_end = as.integer(year_end), source_url = as.character(source_url)),
    by = "year_end"
  )
  built$built_at <- NA_character_
  dplyr::bind_rows(plan[plan$action == "reuse", cols], built[cols]) |>
    dplyr::arrange(.data$year_end)
}
