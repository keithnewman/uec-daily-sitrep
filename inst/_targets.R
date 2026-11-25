library(targets)
# Pipeline steps are exported functions of the package, so the package must be
# installed (or loaded) before the pipeline runs. tar_source() cannot be used here:
# an installed package has no R/ directory, so system.file("R", ...) is "".
tar_option_set(packages = "uec.daily.sitrep")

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
  )
)
