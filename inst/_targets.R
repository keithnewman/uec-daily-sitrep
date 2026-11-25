requireNamespace("targets", quietly = TRUE)
library(targets)
# TODO (module 5): replace tar_source() with tar_option_set(packages = ...) and
# run via an installed copy of this script. An installed package has no R/ dir.
targets::tar_source(system.file("R", package = "uec.daily.sitrep"))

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
      download_sitrep_files(available_years, dest = "data/raw")
    },
    pattern = map(available_years, sitrep_url),
    format = "file"
  )
)
