metric_lookup <- function() {
  read_extdata_csv("metric_lookup.csv")
}

trust_mergers <- function() {
  out <- read_extdata_csv("trust_mergers.csv")
  out$effective_date <- as.Date(out$effective_date)
  out
}

read_extdata_csv <- function(file) {
  path <- system.file("extdata", file, package = "uec.daily.sitrep")
  if (!nzchar(path)) {
    cli::cli_abort("Can't find {.file {file}} in the {.pkg uec.daily.sitrep} package.")
  }
  out <- utils::read.csv(
    path,
    colClasses = "character", na.strings = character(), encoding = "UTF-8"
  )
  dplyr::as_tibble(out)
}
