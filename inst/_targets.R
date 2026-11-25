library(targets)
# Pipeline steps are exported functions of the package, so the package must be
# installed (or loaded) before the pipeline runs. tar_source() cannot be used here:
# an installed package has no R/ directory, so system.file("R", ...) is "".
tar_option_set(packages = "uec.daily.sitrep")

# Gold Parquet files and manifest.json; module 8 copies this directory into the dashboard.
gold_dir <- "pipeline-data/gold"

list(
  tar_target(years, 2022:get_year_end(Sys.Date())),
  # Seasons whose workbook is published; unpublished ones are warned about and skipped.
  tar_target(
    available_years,
    years[!is.na(get_download_url(years))]
  ),
  # format = "url" tracks the remote ETag / Last-Modified, so a season is only
  # downloaded again when NHS England republishes it.
  tar_target(
    sitrep_url,
    get_download_url(available_years),
    pattern = map(available_years),
    format = "url"
  ),
  tar_target(
    sitrep_file,
    {
      sitrep_url # dependency: re-download when the remote file changes
      download_sitrep_files(available_years, dest = "pipeline-data/raw")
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
      "pipeline-data/reports/silver_validation.html"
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
  # (e.g. beds_daily/season=2025-26.parquet), so module 5 can reuse past seasons' files.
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
  # Cross-season tables are rebuilt from the per-season files, never from silver, so they
  # stay correct when module 5 restores past seasons from the cache.
  tar_target(gold_trusts, build_trust_dim(read_gold(gold_season_files)$trust_seasons)),
  tar_target(gold_shared_files, write_gold_shared(gold_trusts, gold_dir), format = "file"),
  # Gold checks run on the files as written, in the same three steps as silver.
  tar_target(
    gold_interrogation,
    interrogate_gold(read_gold(c(gold_season_files, gold_shared_files)))
  ),
  tar_target(
    gold_validation_report,
    write_validation_report(gold_interrogation, "pipeline-data/reports/gold_validation.html"),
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
      c(gold_season_files, gold_shared_files, gold_validation_file),
      seasons = dplyr::left_join(
        silver_periods,
        dplyr::tibble(year_end = available_years, source_url = sitrep_url),
        by = "year_end"
      )
    ),
    format = "file"
  )
)
