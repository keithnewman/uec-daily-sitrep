#' Decide which seasons to rebuild and restore the rest from a cache
#'
#' @description
#' Every GitHub Actions run starts with an empty `targets` store, so the
#' pipeline uses the previously published gold files as its cache.
#' `plan_gold_seasons()` decides, for each season, whether to reuse its cached
#' files or to build it from the source workbook. It copies the reused files
#' into `dir`.
#'
#' A season is reused only when all of these hold:
#'
#' * it is frozen, meaning its workbook has stopped changing (see below);
#' * no rebuild was requested (`rebuild_all`);
#' * the cache's `manifest.json` lists it, with every per-season gold table;
#' * its `pipeline_version` matches the current code's;
#' * every cached file downloads and matches its manifest checksum.
#'
#' Otherwise the season is built from source. If the cache can't be read at
#' all (the first run, a 404 or a network error), every season is built, with a
#' warning. The cache only makes runs faster: the result is the same without
#' it.
#'
#' @details
#' A season's workbook is republished weekly from late November to about the
#' end of March, and NHS England only revises figures for 14 days. So the
#' current season is always rebuilt, and a past season is frozen once three
#' weeks have passed since the last day its data covers (`period_end` in the
#' cache's manifest).
#'
#' @param year_end Integer vector of season end years to plan.
#' @param cache Where the previous gold files are: the URL of the published
#'   gold directory, or a local directory. `NULL` or `""` means no cache, so
#'   every season is built.
#' @param dir The gold output directory. Reused files are copied into it.
#' @param rebuild_all If `TRUE`, build every season from source, ignoring the
#'   cache.
#' @param today The date to apply the freeze rule on.
#' @return A tibble with one row per season, in `year_end` order:
#'   * `season`, `year_end`;
#'   * `action`: `"reuse"` or `"build"`;
#'   * `reason`: why, e.g. `"not frozen"` or `"pipeline version changed"`;
#'   * `files`: a list of the restored file paths (empty when built);
#'   * `period_start`, `period_end`, `published`, `source_url` and `built_at`:
#'     the cached manifest's entries for reused seasons, missing when built.
#' @seealso [run_pipeline()], [write_gold_manifest()]
#' @export
#' @examples
#' # With no cache, every season is built.
#' plan_gold_seasons(2022:2026, cache = NULL, dir = tempfile(), today = as.Date("2026-06-01"))
plan_gold_seasons <- function(year_end, cache = NULL, dir, rebuild_all = FALSE,
                              today = Sys.Date()) {
  if (!is.numeric(year_end) || length(year_end) == 0L || anyNA(year_end)) {
    cli::cli_abort("{.var year_end} must be a non-empty vector of season end years.")
  }
  if (!rlang::is_bool(rebuild_all)) {
    cli::cli_abort("{.var rebuild_all} must be {.val TRUE} or {.val FALSE}.")
  }
  check_dir(dir)
  year_end <- sort(unique(as.integer(year_end)))
  plan <- dplyr::tibble(
    season = season_label(year_end),
    year_end = year_end,
    action = "build",
    reason = "not frozen",
    files = rep(list(character()), length(year_end)),
    period_start = as.Date(NA),
    period_end = as.Date(NA),
    published = as.Date(NA),
    source_url = NA_character_,
    built_at = NA_character_
  )
  # Only past seasons can be frozen; whether one is depends on its period_end, from the cache.
  past <- year_end < get_year_end(today)
  log_info("Planning {length(year_end)} season{?s}; {sum(past)} {?is/are} past.")
  if (rebuild_all) {
    plan$reason[past] <- "rebuild requested"
  } else if (!any(past)) {
    # Nothing could be reused, so there is no need to read the cache.
  } else if (is.null(cache) || !nzchar(cache)) {
    plan$reason[past] <- "no cache"
  } else {
    manifest <- read_cache_manifest(cache)
    if (is.null(manifest)) {
      plan$reason[past] <- "cache unavailable"
    } else {
      for (i in which(past)) {
        restored <- restore_cached_season(manifest, plan$season[[i]], cache, dir, today)
        plan$reason[[i]] <- restored$reason
        if (!is.null(restored$entry)) {
          e <- restored$entry
          plan$action[[i]] <- "reuse"
          plan$files[[i]] <- restored$files
          plan$period_start[[i]] <- as_cached_date(e$period_start)
          plan$period_end[[i]] <- as_cached_date(e$period_end)
          plan$published[[i]] <- as_cached_date(e$published)
          plan$source_url[[i]] <- e$source_url %||% NA_character_
          plan$built_at[[i]] <- e$built_at %||% NA_character_
        }
      }
    }
  }
  for (i in seq_len(nrow(plan))) {
    log_info("Season {plan$season[[i]]}: {plan$action[[i]]} ({plan$reason[[i]]}).")
  }
  plan
}

# NHS England only revises figures for 14 days; a week's margin on top.
revision_days <- function() {
  21L
}

# TRUE for seasons whose figures can't change any more: older than the current season, and
# more than revision_days() past the last day their data covers. An unknown period_end is
# never frozen.
season_frozen <- function(year_end, period_end, today = Sys.Date(), days = revision_days()) {
  past <- year_end < get_year_end(today)
  out <- past & !is.na(period_end) & today > as.Date(period_end) + days
  out %in% TRUE
}

# Reads the cache's manifest.json, or warns and returns NULL if it can't.
read_cache_manifest <- function(cache) {
  tmp <- tempfile(fileext = ".json")
  on.exit(unlink(tmp), add = TRUE)
  log_debug("Reading the gold cache manifest from {.path {cache}}.")
  tryCatch(
    {
      fetch_cache_file(cache, "manifest.json", tmp)
      manifest <- jsonlite::read_json(tmp, simplifyVector = FALSE)
      if (!is.list(manifest$seasons)) {
        cli::cli_abort("It has no {.field seasons} list.")
      }
      manifest
    },
    error = function(e) {
      cli::cli_warn(c(
        "Can't read the gold cache manifest, so every season will be built from source.",
        "i" = "Cache: {.path {cache}}",
        "x" = "{conditionMessage(e)}"
      ))
      NULL
    }
  )
}

# Restores one season from the cache into `dir`. Returns the reason, plus the manifest
# entry and restored paths when the season is reused (entry is NULL otherwise).
restore_cached_season <- function(manifest, season, cache, dir, today = Sys.Date()) {
  no <- function(reason) list(reason = reason, entry = NULL, files = character())
  entries <- purrr::keep(manifest$seasons, \(s) identical(s$season, season))
  if (length(entries) != 1L) {
    return(no("not in cache"))
  }
  entry <- entries[[1]]
  period_end <- as_cached_date(entry$period_end)
  year_end <- as.integer(substr(season, 1L, 4L)) + 1L
  if (!season_frozen(year_end, period_end, today)) {
    return(no(if (is.na(period_end)) "no period end in cache" else "revisions still possible"))
  }
  if (!identical(as.character(entry$pipeline_version), pipeline_version())) {
    return(no("pipeline version changed"))
  }
  tables <- gold_tables()
  expected <- tables$table[tables$partitioned]
  files <- entry$files
  if (!is.list(files) || !setequal(names(files), expected)) {
    return(no("cached tables differ"))
  }
  paths <- purrr::map_chr(files, \(f) f$path %||% NA_character_)
  # Paths come from the cache, so only accept the layout write_gold_season() produces.
  ok_path <- paths == file.path(names(files), paste0("season=", season, ".parquet"))
  if (!all(ok_path %in% TRUE)) {
    return(no("cached paths differ"))
  }

  staging <- tempfile("gold_cache_")
  on.exit(unlink(staging, recursive = TRUE), add = TRUE)
  fetched <- tryCatch(
    {
      for (p in paths) fetch_cache_file(cache, p, file.path(staging, p))
      TRUE
    },
    error = function(e) {
      cli::cli_warn(c(
        "Can't fetch the cached files for season {.val {season}}; building it from source.",
        "x" = "{conditionMessage(e)}"
      ))
      FALSE
    }
  )
  if (!fetched) {
    return(no("cache fetch failed"))
  }
  md5 <- unname(tools::md5sum(file.path(staging, paths)))
  expected_md5 <- purrr::map_chr(files, \(f) f$md5 %||% NA_character_)
  if (!identical(md5, unname(expected_md5))) {
    cli::cli_warn(paste(
      "A cached file for season {.val {season}} doesn't match its checksum;",
      "building it from source."
    ))
    return(no("checksum mismatch"))
  }
  log_debug("Fetched and checked {length(paths)} cached file{?s} for season {season}.")
  dest <- file.path(dir, paths)
  purrr::walk(unique(dirname(dest)), dir.create, recursive = TRUE, showWarnings = FALSE)
  if (!all(file.copy(file.path(staging, paths), dest, overwrite = TRUE))) {
    cli::cli_abort("Can't copy the cached files for season {.val {season}} into {.path {dir}}.")
  }
  log_success("Restored season {season} from the cache.")
  list(reason = "restored from cache", entry = entry, files = unname(dest))
}

# Copies `path` (relative to the cache) from a cache URL or directory to `dest`.
fetch_cache_file <- function(cache, path, dest) {
  dir.create(dirname(dest), recursive = TRUE, showWarnings = FALSE)
  log_debug("Fetching {.file {path}} from the cache.")
  if (grepl("^https?://", cache)) {
    # download.file() warns as well as erroring on a 404; the error says enough.
    suppressWarnings(download_file(paste0(sub("/+$", "", cache), "/", path), dest))
  } else {
    src <- file.path(cache, path)
    if (!file.exists(src)) {
      cli::cli_abort("Can't find {.file {src}}.")
    }
    if (!file.copy(src, dest, overwrite = TRUE)) {
      cli::cli_abort("Can't copy {.file {src}}.")
    }
  }
  invisible(dest)
}

as_cached_date <- function(x) {
  if (is.null(x)) as.Date(NA) else as.Date(x)
}
