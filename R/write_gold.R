#' Write and read the gold Parquet files
#'
#' @description
#' The gold layer is written to one directory as Parquet files:
#'
#' * `write_gold_season()` writes one season's tables, one file per table, to
#'   `<dir>/<table>/season=<season>.parquet` (for example
#'   `beds_daily/season=2025-26.parquet`). Each season can then be reused or
#'   rebuilt on its own.
#' * `write_gold_shared()` writes the cross-season tables: `trusts.parquet`
#'   (from [build_trust_dim()]), `validation_issues.parquet` (from
#'   [find_gold_issues()]), `dictionary.parquet` (from [gold_dictionary()]) and
#'   `tables.parquet` (the table names, layout and descriptions from
#'   [gold_tables()]). The last two are the published data dictionary.
#' * `write_gold_validation()` writes `validation.parquet`, the summary of
#'   every check from one or more validation runs.
#' * `write_gold_manifest()` writes `manifest.json`, which lists each season
#'   and every file with its MD5 checksum and row count. The dashboard reads it
#'   to find the files.
#' * `read_gold()` reads gold files back, binding each table's seasons
#'   together.
#'
#' @param gold One season's gold tables, as returned by [build_gold_season()].
#' @param dir The gold output directory. It is created if needed.
#' @param trusts The trust dimension, from [build_trust_dim()].
#' @param issues The failing figures, from [find_gold_issues()].
#' @param dictionary The gold data dictionary.
#' @param validations A list of `uec_validation` objects, from
#'   [interrogate_silver()] and [interrogate_gold()].
#' @param files Paths of gold files, all inside `dir` for
#'   `write_gold_manifest()`.
#' @param seasons A table with one row per season: `season`, `year_end`,
#'   `period_start`, `period_end`, `published` and `source_url` (the workbook
#'   address). Every season with files must be in it. An optional `built_at`
#'   column (text, as in the manifest) keeps the build time of a season
#'   restored from the cache; seasons without one get `built_at`.
#' @param built_at When the files were built.
#' @return
#' * The `write_` functions return the paths of the files written, so they
#'   can be used as `format = "file"` targets.
#' * `read_gold()` returns a named list of tibbles, one per table.
#' @seealso [build_gold_season()], [interrogate_gold()]
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   gold <- build_gold_season(silver, tidy_sitrep_footnotes(bronze$footnotes, silver$trust))
#'   dir <- tempfile()
#'   files <- write_gold_season(gold, dir)
#'   tables <- read_gold(files)
#'   names(tables)
#' }
write_gold_season <- function(gold, dir) {
  if (!is.list(gold) || !all(c("season", "tables") %in% names(gold))) {
    cli::cli_abort("{.var gold} must be the list returned by {.fn build_gold_season}.")
  }
  check_dir(dir)
  paths <- file.path(dir, names(gold$tables), paste0("season=", gold$season, ".parquet"))
  purrr::walk2(gold$tables, paths, write_gold_parquet)
  log_success("Gold {gold$season}: wrote {length(paths)} Parquet file{?s} to {.path {dir}}.")
  paths
}

#' @rdname write_gold_season
#' @export
write_gold_shared <- function(trusts, dir, issues, dictionary = gold_dictionary()) {
  check_dir(dir)
  tables <- list(
    trusts = conform_gold(dplyr::arrange(trusts, .data$trust_code), "trusts", dictionary),
    validation_issues = conform_gold(issues, "validation_issues", dictionary),
    dictionary = conform_gold(dictionary, "dictionary", dictionary),
    tables = conform_gold(
      gold_tables()[c("table", "partitioned", "description")], "tables", dictionary
    )
  )
  paths <- file.path(dir, paste0(names(tables), ".parquet"))
  purrr::walk2(tables, paths, write_gold_parquet)
  log_success(
    "Gold: wrote the shared tables ({format_n(nrow(tables$trusts))} trusts, ",
    "{format_n(nrow(tables$validation_issues))} data-quality ",
    "{cli::qty(nrow(tables$validation_issues))}issue{?s})."
  )
  paths
}

#' @rdname write_gold_season
#' @export
write_gold_validation <- function(validations, dir, dictionary = gold_dictionary()) {
  check_dir(dir)
  if (inherits(validations, "uec_validation")) validations <- list(validations)
  purrr::walk(validations, check_validation_object)
  no_stage <- !purrr::map_lgl(validations, \(v) rlang::is_string(v$stage))
  if (any(no_stage)) {
    cli::cli_abort(c(
      "Validation{?s} {which(no_stage)} {?has/have} no {.field stage}.",
      "i" = paste(
        "Re-run {.fn interrogate_silver} or {.fn interrogate_gold} to recreate",
        "{cli::qty(sum(no_stage))}{?it/them}."
      )
    ))
  }
  report <- purrr::map(validations, \(v) dplyr::mutate(v$report, stage = v$stage, .before = 1L)) |>
    purrr::list_rbind()
  path <- file.path(dir, "validation.parquet")
  write_gold_parquet(conform_gold(report, "validation", dictionary), path)
  log_debug("Gold: wrote {nrow(report)} validation result{?s} to {.file {path}}.")
  path
}

#' @rdname write_gold_season
#' @export
write_gold_manifest <- function(dir, files, seasons, built_at = Sys.time()) {
  check_dir(dir)
  check_columns(
    seasons,
    c("season", "year_end", "period_start", "period_end", "published", "source_url"),
    "seasons"
  )
  info <- gold_file_info(files, dir)
  unknown <- setdiff(stats::na.omit(info$season), seasons$season)
  if (length(unknown) > 0L) {
    cli::cli_abort("{.var seasons} has no row for season{?s} {.val {unknown}}.")
  }
  built <- format(built_at, "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
  file_list <- function(x) {
    entries <- purrr::pmap(
      x[c("path", "md5", "rows")],
      \(path, md5, rows) list(path = path, md5 = md5, rows = rows)
    )
    stats::setNames(entries, x$table)
  }
  seasons <- seasons[seasons$season %in% info$season, ]
  seasons <- seasons[order(seasons$year_end), ]
  manifest <- list(
    pipeline_version = pipeline_version(),
    built_at = built,
    seasons = purrr::map(seq_len(nrow(seasons)), \(i) {
      s <- seasons[i, ]
      list(
        season = s$season,
        year_end = as.integer(s$year_end),
        period_start = format_date(s$period_start),
        period_end = format_date(s$period_end),
        published = format_date(s$published),
        source_url = s$source_url,
        pipeline_version = pipeline_version(),
        built_at = if ("built_at" %in% names(s) && !is.na(s$built_at)) s$built_at else built,
        files = file_list(info[!is.na(info$season) & info$season == s$season, ])
      )
    }),
    tables = file_list(info[is.na(info$season), ])
  )
  path <- file.path(dir, "manifest.json")
  jsonlite::write_json(manifest, path, auto_unbox = TRUE, pretty = TRUE, null = "null", na = "null")
  log_success(
    "Gold: wrote the manifest for {nrow(seasons)} season{?s} and {nrow(info)} file{?s} ",
    "to {.file {path}}."
  )
  path
}

#' @rdname write_gold_season
#' @export
read_gold <- function(files) {
  missing <- files[!file.exists(files)]
  if (length(missing) > 0L) {
    cli::cli_abort("Can't find gold file{?s} {.file {missing}}.")
  }
  tables <- gold_table_name(files)
  log_debug("Reading {length(files)} gold file{?s} ({length(unique(tables))} table{?s}).")
  purrr::map(split(files, factor(tables, unique(tables))), \(f) {
    purrr::map(sort(f), \(x) dplyr::as_tibble(nanoparquet::read_parquet(x))) |>
      purrr::list_rbind()
  })
}

write_gold_parquet <- function(x, path) {
  dir.create(dirname(path), recursive = TRUE, showWarnings = FALSE)
  nanoparquet::write_parquet(x, path, compression = "snappy")
  invisible(path)
}

# Table and season from a gold file path: `beds_daily/season=2025-26.parquet` or
# `trusts.parquet`.
gold_table_name <- function(files) {
  base <- basename(files)
  ifelse(
    startsWith(base, "season="),
    basename(dirname(files)),
    sub("\\.parquet$", "", base)
  )
}

gold_file_info <- function(files, dir) {
  root <- normalizePath(dir, winslash = "/", mustWork = TRUE)
  full <- normalizePath(files, winslash = "/", mustWork = TRUE)
  outside <- !startsWith(full, paste0(root, "/"))
  if (any(outside)) {
    cli::cli_abort(paste(
      "{cli::qty(sum(outside))}Gold file{?s} {.file {files[outside]}} {?is/are} not in",
      "{.path {dir}}."
    ))
  }
  base <- basename(full)
  dplyr::tibble(
    path = substring(full, nchar(root) + 2L),
    table = gold_table_name(full),
    season = ifelse(
      startsWith(base, "season="), sub("^season=(.*)\\.parquet$", "\\1", base), NA_character_
    ),
    md5 = unname(tools::md5sum(full)),
    rows = vapply(full, \(f) as.integer(nanoparquet::read_parquet_info(f)$num_rows), integer(1),
                  USE.NAMES = FALSE)
  )
}

format_date <- function(x) {
  if (is.na(x)) NA_character_ else format(as.Date(x), "%Y-%m-%d")
}

check_dir <- function(dir) {
  if (!is.character(dir) || length(dir) != 1L || is.na(dir) || !nzchar(dir)) {
    cli::cli_abort("{.var dir} must be a single directory path.")
  }
  dir.create(dir, recursive = TRUE, showWarnings = FALSE)
  invisible(dir)
}
