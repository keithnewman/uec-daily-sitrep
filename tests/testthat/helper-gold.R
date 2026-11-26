# A tiny silver season: two trusts in one region and one in another, over two days, with one
# beds metric, one illness metric and one A&E metric.
gold_silver_fixture <- function() {
  trust <- tidyr::expand_grid(
    date = as.Date("2024-11-25") + 0:1,
    trust_code = c("RAL", "RAP", "RH5"),
    metric = c("ga_adult_beds_open", "flu_ga_beds_occupied", "ae_closures")
  )
  trust$season <- "2024-25"
  trust$year_end <- 2025L
  trust$region <- ifelse(trust$trust_code == "RH5", "South West", "London")
  trust$trust_name <- paste("Trust", trust$trust_code)
  trust$sheet <- "x"
  trust$value <- 10
  # RAP is missing on day 1 for flu, and every London flu value is missing on day 2.
  trust$value[trust$trust_code == "RAP" & trust$metric == "flu_ga_beds_occupied"] <- NA
  trust$value[trust$region == "London" & trust$metric == "flu_ga_beds_occupied" &
                trust$date == as.Date("2024-11-26")] <- NA
  england <- dplyr::summarise(
    trust, value = sum(.data$value, na.rm = TRUE),
    .by = c("season", "year_end", "date", "sheet", "metric")
  )
  england$aggregate <- "all_acute_trusts"
  list(trust = trust, england = england)
}

gold_footnotes_fixture <- function() {
  dplyr::tibble(
    season = c("2023-24", "2024-25", "2024-25"),
    year_end = c(2024L, 2025L, 2025L),
    footnote_no = c("1", "2", "1"),
    text = c("old", "second", "first on another sheet"),
    sheets = "Flu",
    trust_codes = c("", "RAL", "")
  )
}

# Builds, writes and reads back a complete gold directory from the fixture.
gold_files_fixture <- function(dir = withr::local_tempdir(.local_envir = parent.frame())) {
  gold <- build_gold_season(gold_silver_fixture(), gold_footnotes_fixture())
  files <- write_gold_season(gold, dir)
  files <- c(files, write_gold_shared(
    build_trust_dim(gold$tables$trust_seasons), dir, find_gold_issues(gold$tables)
  ))
  list(dir = dir, files = files)
}
