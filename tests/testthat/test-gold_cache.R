# A published gold directory (the cache) holding the 2024-25 fixture season, with a manifest.
cache_fixture <- function(env = parent.frame()) {
  fx <- gold_files_fixture(withr::local_tempdir(.local_envir = env))
  seasons <- dplyr::tibble(
    season = "2024-25", year_end = 2025L,
    period_start = as.Date("2024-11-25"), period_end = as.Date("2025-03-30"),
    published = as.Date("2025-04-03"), source_url = "https://example.org/b.xlsx"
  )
  write_gold_manifest(fx$dir, fx$files, seasons,
                      built_at = as.POSIXct("2025-05-01 09:00:00", tz = "UTC"))
  fx$dir
}

plan_quietly <- function(...) suppressMessages(plan_gold_seasons(...))

# 2024-25 is frozen on this date; 2025-26 is the current season.
summer <- as.Date("2026-06-01")

edit_manifest <- function(dir, f) {
  path <- file.path(dir, "manifest.json")
  m <- f(jsonlite::read_json(path))
  jsonlite::write_json(m, path, auto_unbox = TRUE, pretty = TRUE, null = "null")
}

test_that("a past season freezes three weeks after the end of its data", {
  end_2425 <- as.Date("2025-03-30")
  # The current season (2025-26 in summer 2026) is never frozen.
  expect_true(season_frozen(2025L, end_2425, as.Date("2026-06-01")))
  expect_false(season_frozen(2026L, as.Date("2026-03-29"), as.Date("2026-06-01")))
  # In December, the season just ended is frozen 21 days after its last data.
  expect_true(season_frozen(2026L, as.Date("2026-03-29"), as.Date("2026-12-03")))
  expect_false(season_frozen(2026L, as.Date("2026-11-20"), as.Date("2026-12-11")))
  expect_true(season_frozen(2026L, as.Date("2026-11-20"), as.Date("2026-12-12")))
  # An unknown end is never frozen.
  expect_false(season_frozen(2025L, as.Date(NA), as.Date("2026-06-01")))
})

test_that("a past season whose data could still be revised is rebuilt", {
  cache <- cache_fixture()
  plan <- plan_quietly(2025, cache = cache, dir = withr::local_tempdir(),
                       today = as.Date("2025-04-15"))
  # 2025-26 hasn't started on this date, so 2024-25 is current, not past.
  expect_identical(plan$reason, "not frozen")
  edit_manifest(cache, \(m) {
    m$seasons[[1]]$period_end <- "2026-11-20"
    m
  })
  plan <- plan_quietly(2025, cache = cache, dir = withr::local_tempdir(),
                       today = as.Date("2026-12-01"))
  expect_identical(plan$reason, "revisions still possible")
})

test_that("without a cache every season is built", {
  plan <- plan_quietly(2024:2026, cache = NULL, dir = withr::local_tempdir(), today = summer)
  expect_identical(plan$season, c("2023-24", "2024-25", "2025-26"))
  expect_identical(plan$action, rep("build", 3))
  expect_identical(plan$reason, c("no cache", "no cache", "not frozen"))
  expect_identical(plan$files, rep(list(character()), 3))
  expect_identical(plan_quietly(2026, cache = "", dir = withr::local_tempdir(),
                                today = summer)$reason, "not frozen")
})

test_that("frozen seasons in the cache are restored, with their checksums and details", {
  cache <- cache_fixture()
  out <- withr::local_tempdir()
  withr::local_options(uec.daily.sitrep.log_level = "info")
  msgs <- testthat::capture_messages(
    plan <- plan_gold_seasons(2024:2026, cache = cache, dir = out, today = summer)
  )
  expect_true(any(grepl("Season 2024-25: reuse \\(restored from cache\\)", msgs)))
  expect_identical(plan$action, c("build", "reuse", "build"))
  expect_identical(plan$reason, c("not in cache", "restored from cache", "not frozen"))
  files <- plan$files[[2]]
  expect_length(files, sum(gold_tables()$partitioned))
  expect_true(all(startsWith(files, out)))
  rel <- substring(files, nchar(out) + 2L)
  expect_equal(unname(tools::md5sum(files)), unname(tools::md5sum(file.path(cache, rel))))
  expect_equal(plan$published[[2]], as.Date("2025-04-03"))
  expect_equal(plan$source_url[[2]], "https://example.org/b.xlsx")
  expect_equal(plan$built_at[[2]], "2025-05-01T09:00:00Z")
  # Built seasons have no cached details.
  expect_true(is.na(plan$built_at[[1]]))
})

test_that("a cache URL is fetched relative to the published directory", {
  cache <- cache_fixture()
  fetched <- character()
  local_mocked_bindings(download_file = function(url, path, ...) {
    fetched <<- c(fetched, url)
    rel <- sub("^https://example.org/site/data/", "", url)
    if (!file.copy(file.path(cache, rel), path, overwrite = TRUE)) stop("404")
    invisible(path)
  })
  plan <- plan_quietly(2025, cache = "https://example.org/site/data/",
                       dir = withr::local_tempdir(), today = summer)
  expect_identical(plan$action, "reuse")
  expect_identical(fetched[[1]], "https://example.org/site/data/manifest.json")
  expect_true("https://example.org/site/data/beds_daily/season=2024-25.parquet" %in% fetched)
})

test_that("a season is rebuilt when the cache can't be trusted", {
  cache <- cache_fixture()
  plan <- function(...) {
    plan_quietly(2025, cache = cache, dir = withr::local_tempdir(), today = summer, ...)
  }
  expect_identical(plan(rebuild_all = TRUE)$reason, "rebuild requested")

  local({
    local_mocked_bindings(pipeline_version = function() "999")
    expect_identical(plan()$reason, "pipeline version changed")
  })

  bad <- file.path(cache, "beds_daily", "season=2024-25.parquet")
  good <- readBin(bad, "raw", file.size(bad))
  writeBin(rev(good), bad)
  expect_warning(p <- plan(), "doesn't match its checksum")
  expect_identical(p$reason, "checksum mismatch")
  writeBin(good, bad)

  file.rename(bad, paste0(bad, ".gone"))
  expect_warning(p <- plan(), "Can't fetch the cached files")
  expect_identical(p$reason, "cache fetch failed")
  file.rename(paste0(bad, ".gone"), bad)

  edit_manifest(cache, \(m) {
    m$seasons[[1]]$files$beds_daily$path <- "../../evil/season=2024-25.parquet"
    m
  })
  expect_identical(plan()$reason, "cached paths differ")
  edit_manifest(cache, \(m) {
    m$seasons[[1]]$files$beds_daily <- NULL
    m
  })
  expect_identical(plan()$reason, "cached tables differ")
})

test_that("an unreadable cache falls back to building every season", {
  missing <- file.path(withr::local_tempdir(), "nothing-here")
  expect_warning(
    plan <- plan_quietly(2024:2026, cache = missing, dir = withr::local_tempdir(),
                         today = summer),
    "every season will be built"
  )
  expect_identical(plan$action, rep("build", 3))
  expect_identical(plan$reason, c("cache unavailable", "cache unavailable", "not frozen"))

  broken <- withr::local_tempdir()
  writeLines("{not json", file.path(broken, "manifest.json"))
  expect_warning(plan_quietly(2025, cache = broken, dir = withr::local_tempdir(),
                              today = summer), "manifest")
})

test_that("the cache isn't read when no season is frozen", {
  local_mocked_bindings(read_cache_manifest = function(cache) stop("should not be read"))
  plan <- plan_quietly(2026, cache = "https://example.org", dir = withr::local_tempdir(),
                       today = summer)
  expect_identical(plan$reason, "not frozen")
})

test_that("plan_gold_seasons() checks its arguments", {
  dir <- withr::local_tempdir()
  expect_error(plan_gold_seasons(integer(), dir = dir), "non-empty")
  expect_error(plan_gold_seasons(2025, dir = dir, rebuild_all = NA), "rebuild_all")
})

test_that("the manifest keeps reused seasons' details and build times", {
  cache <- cache_fixture()
  out <- withr::local_tempdir()
  plan <- plan_quietly(2025:2026, cache = cache, dir = out, today = summer)
  periods <- dplyr::tibble(
    season = "2025-26", year_end = 2026L, period_start = as.Date("2025-11-24"),
    period_end = as.Date("2026-03-29"), published = as.Date("2026-04-02")
  )
  seasons <- gold_manifest_seasons(plan, periods, 2026L, "https://example.org/c.xlsx")
  expect_identical(seasons$season, c("2024-25", "2025-26"))
  expect_identical(seasons$source_url, paste0("https://example.org/", c("b", "c"), ".xlsx"))
  expect_identical(seasons$built_at, c("2025-05-01T09:00:00Z", NA))

  # Only the reused season is written; give the built season no files to keep this small.
  path <- write_gold_manifest(out, plan$files[[1]], seasons,
                              built_at = as.POSIXct("2026-06-01 09:00:00", tz = "UTC"))
  m <- jsonlite::read_json(path)
  expect_identical(m$built_at, "2026-06-01T09:00:00Z")
  expect_identical(m$seasons[[1]]$built_at, "2025-05-01T09:00:00Z")
  # The restored files are byte-identical, so the manifest entry is too.
  cached <- jsonlite::read_json(file.path(cache, "manifest.json"))
  expect_identical(m$seasons[[1]]$files, cached$seasons[[1]]$files)
})

test_that("available_seasons() keeps published seasons and stops if there are none", {
  local_mocked_bindings(get_download_url = function(year_end) {
    ifelse(year_end == 2027L, NA_character_, "https://example.org/x.xlsx")
  })
  expect_identical(available_seasons(c(2026L, 2027L)), 2026L)
  expect_identical(available_seasons(integer()), integer())
  expect_error(available_seasons(2027L), "None of the seasons")
  expect_identical(available_seasons(c(2025L, 2026L), url = c(NA, "https://x")), 2026L)
  expect_error(available_seasons(2026L, url = character()), "one element")
})

test_that("run_pipeline() logs an error when the pipeline fails, and rethrows it", {
  local_mocked_bindings(tar_make = function(...) stop("boom"), .package = "targets")
  withr::local_options(uec.daily.sitrep.log_level = "error")
  out <- file.path(withr::local_tempdir(), "data")
  expect_error(
    expect_message(run_pipeline(output_dir = out, log_level = "error"),
                   "The pipeline failed", class = "uec_log_error"),
    "boom"
  )
})

test_that("pipeline settings come from the environment, with local defaults", {
  withr::local_envvar(UEC_DATA_DIR = NA, UEC_CACHE = NA, UEC_REBUILD_ALL = NA)
  s <- pipeline_settings()
  expect_identical(s$gold_dir, file.path("pipeline-data", "gold"))
  expect_identical(s$cache, "")
  expect_false(s$rebuild_all)

  withr::local_envvar(UEC_DATA_DIR = "out", UEC_CACHE = "https://x", UEC_REBUILD_ALL = "true")
  s <- pipeline_settings()
  expect_identical(s$reports_dir, file.path("out", "reports"))
  expect_identical(s$cache, "https://x")
  expect_true(s$rebuild_all)
})

test_that("run_pipeline() passes its settings to the pipeline and restores the environment", {
  withr::local_envvar(UEC_CACHE = "before", UEC_REBUILD_ALL = NA, UEC_LOG_LEVEL = NA)
  seen <- NULL
  local_mocked_bindings(
    tar_make = function(script, store, ...) {
      seen <<- list(script = script, store = store, settings = pipeline_settings(),
                    log_level = Sys.getenv("UEC_LOG_LEVEL"))
    },
    .package = "targets"
  )
  out <- file.path(withr::local_tempdir(), "data")
  manifest <- suppressMessages(
    run_pipeline(store = "s", output_dir = out, cache = "https://x", rebuild_all = TRUE,
                 log_level = "DEBUG")
  )
  expect_identical(manifest, file.path(out, "gold", "manifest.json"))
  expect_identical(seen$store, "s")
  expect_true(endsWith(seen$script, "_targets.R"))
  expect_identical(seen$settings$cache, "https://x")
  expect_true(seen$settings$rebuild_all)
  expect_identical(Sys.getenv("UEC_CACHE"), "before")
  expect_identical(Sys.getenv("UEC_REBUILD_ALL", unset = NA), NA_character_)
  # The pipeline process gets the log level through the environment.
  expect_identical(seen$log_level, "debug")
  expect_identical(Sys.getenv("UEC_LOG_LEVEL", unset = NA), NA_character_)
  expect_identical(getOption("uec.daily.sitrep.log_level"), "off")
  expect_error(run_pipeline(output_dir = out, rebuild_all = "yes"), "rebuild_all")
  expect_error(run_pipeline(output_dir = out, log_level = "loud"), "log_level")
})
