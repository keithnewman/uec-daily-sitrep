library(targets)
# Pipeline steps are exported functions of the package, so the package must be
# installed (or loaded) before the pipeline runs. tar_source() cannot be used here:
# an installed package has no R/ directory, so system.file("R", ...) is "".
# Run it with uec.daily.sitrep::run_pipeline(), which sets these from its arguments.
tar_option_set(packages = "uec.daily.sitrep")
settings <- uec.daily.sitrep::pipeline_settings()

# Gold Parquet files and manifest.json; module 8 copies this directory into the dashboard.
gold_dir <- settings$gold_dir

list(
  # Always runs: targets doesn't see the date change, so a persistent store would otherwise
  # miss a new season starting on 1 December.
  tar_target(years, 2022:get_year_end(Sys.Date()), cue = tar_cue("always")),
  # Which seasons to build from source, and which to reuse from the cache (the previously
  # published gold files). Reused seasons' files are copied into gold_dir. It always runs,
  # because the date, the cache and the rebuild request can all change between runs.
  tar_target(
    season_plan,
    plan_gold_seasons(
      years, cache = settings$cache, dir = gold_dir, rebuild_all = settings$rebuild_all
    ),
    cue = tar_cue("always")
  ),
  tar_target(restored_files, as.character(unlist(season_plan$files)), format = "file"),
  # Workbook links for the seasons to build, looked up once per run: the stored link, then the
  # WordPress API, then the season page (see get_download_url()). Fails the run if a season's
  # link can't be found. Always runs, so a newly published workbook is picked up. Reused
  # seasons are never looked up or downloaded, so a broken old link can't fail a run.
  tar_target(build_years, season_plan$year_end[season_plan$action == "build"]),
  tar_target(build_urls, get_download_url(build_years), cue = tar_cue("always")),
  # Seasons to build whose workbook is published; unpublished ones are warned about and
  # skipped.
  tar_target(available_years, available_seasons(build_years, url = build_urls)),
  # format = "url" tracks the remote ETag / Last-Modified, so a season is only
  # downloaded again when NHS England republishes it.
  tar_target(
    sitrep_url,
    build_urls[match(available_years, build_years)],
    pattern = map(available_years),
    format = "url"
  ),
  tar_target(
    sitrep_file,
    {
      # Depends on sitrep_url, so a season is re-downloaded when the remote file changes.
      download_sitrep_files(available_years, dest = settings$raw_dir, url = sitrep_url)
    },
    pattern = map(available_years, sitrep_url),
    format = "file"
  ),
  # Bronze layer: faithful long-format copies of each workbook, one branch per season.
  tar_target(
    bronze,
    read_sitrep_workbook(sitrep_file, year_end = available_years),
    pattern = map(sitrep_file, available_years),
    iteration = "list"
  ),
  tar_target(bronze_cells, dplyr::bind_rows(lapply(bronze, `[[`, "cells"))),
  tar_target(bronze_footnotes, dplyr::bind_rows(lapply(bronze, `[[`, "footnotes"))),
  # Silver layer: tidy, typed tables. Each season is tidied in its own branch, so only a
  # republished season is redone; the cross-season tables are cheap and always rebuilt.
  # Silver covers only the seasons built this run: reused seasons skip straight to gold.
  tar_target(
    silver_branch,
    tidy_sitrep_cells(bronze$cells),
    pattern = map(bronze),
    iteration = "list"
  ),
  tar_target(silver_trust, dplyr::bind_rows(lapply(silver_branch, `[[`, "trust"))),
  tar_target(silver_england, dplyr::bind_rows(lapply(silver_branch, `[[`, "england"))),
  tar_target(silver_periods, sitrep_periods(bronze_cells)),
  tar_target(trusts, build_trust_dim(silver_trust)),
  tar_target(silver_footnotes, tidy_sitrep_footnotes(bronze_footnotes, silver_trust)),
  # Validation runs in three steps so the HTML report is written even when a hard check
  # fails: interrogate (never errors), write the report, then check (errors on a hard
  # failure, stopping everything downstream; soft failures only warn).
  tar_target(
    silver_interrogation,
    interrogate_silver(
      list(trust = silver_trust, england = silver_england),
      trusts = trusts,
      periods = silver_periods
    )
  ),
  tar_target(
    silver_validation_report,
    write_validation_report(
      silver_interrogation,
      file.path(settings$reports_dir, "silver_validation.html")
    ),
    format = "file"
  ),
  tar_target(
    silver_validation,
    {
      silver_validation_report # dependency: the report is written before any error
      check_validation(silver_interrogation)
    }
  ),
  # Gold layer: dashboard-shaped Parquet files in gold_dir, one file per table per season
  # (e.g. beds_daily/season=2025-26.parquet), so past seasons can be reused from the cache.
  tar_target(
    gold_season,
    {
      silver_validation # dependency: a hard silver failure stops gold
      build_gold_season(silver_branch, silver_footnotes)
    },
    pattern = map(silver_branch),
    iteration = "list"
  ),
  tar_target(
    gold_season_files,
    write_gold_season(gold_season, gold_dir),
    pattern = map(gold_season),
    format = "file"
  ),
  # Every season's files: built this run or restored from the cache.
  tar_target(gold_files, c(gold_season_files, restored_files), format = "file"),
  # Cross-season tables are rebuilt from the per-season files, never from silver, so they
  # stay correct when past seasons are restored from the cache.
  tar_target(gold_trusts, build_trust_dim(read_gold(gold_files)$trust_seasons)),
  # Figures that fail a soft check, for the dashboard to flag. Found in gold, not silver,
  # so that restored seasons are covered too.
  tar_target(gold_issues, find_gold_issues(read_gold(gold_files))),
  tar_target(
    gold_shared_files,
    write_gold_shared(gold_trusts, gold_dir, gold_issues),
    format = "file"
  ),
  # Gold checks run on the files as written (restored ones too, so a bad earlier
  # deployment can't persist), in the same three steps as silver.
  tar_target(
    gold_interrogation,
    interrogate_gold(read_gold(c(gold_files, gold_shared_files)))
  ),
  tar_target(
    gold_validation_report,
    write_validation_report(
      gold_interrogation, file.path(settings$reports_dir, "gold_validation.html")
    ),
    format = "file"
  ),
  tar_target(
    gold_validation,
    {
      gold_validation_report # dependency: the report is written before any error
      check_validation(gold_interrogation)
    }
  ),
  tar_target(
    gold_validation_file,
    {
      gold_validation # dependency: only a passing run is summarised for publishing
      write_gold_validation(list(silver_interrogation, gold_interrogation), gold_dir)
    },
    format = "file"
  ),
  # The manifest is written last: its presence marks a complete, validated gold directory.
  tar_target(
    gold_manifest,
    write_gold_manifest(
      gold_dir,
      c(gold_files, gold_shared_files, gold_validation_file),
      seasons = gold_manifest_seasons(season_plan, silver_periods, available_years, sitrep_url)
    ),
    format = "file"
  )
)
