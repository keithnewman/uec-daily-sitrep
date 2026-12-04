test_that("the dictionary covers every table and puts each metric in one trust table", {
  dict <- gold_dictionary()
  tables <- gold_tables()
  expect_setequal(unique(dict$table), tables$table)
  expect_true(all(dict$type %in% c("string", "integer", "date", "boolean")))
  expect_false(anyDuplicated(dict[c("table", "column")]) > 0)

  metrics <- unique(metric_lookup()$metric)
  trust_tables <- gold_trust_tables()
  expect_identical(trust_tables, c("beds_daily", "illness_daily", "ae_daily", "staff_daily"))
  in_trust <- dict$column[dict$table %in% trust_tables & dict$metric]
  expect_setequal(in_trust, metrics)
  expect_false(anyDuplicated(in_trust) > 0)
  for (tbl in c("region_daily", "england_daily")) {
    expect_setequal(dict$column[dict$table == tbl & dict$metric], metrics)
  }
  expect_true(all(dict$type[dict$metric] == "integer"))
  expect_equal(dict$column[dict$table == "beds_daily" & dict$key],
               c("season", "date", "trust_code"))
})

test_that("a metric without a known topic is an error", {
  lookup <- metric_lookup()
  lookup$topic[[1]] <- "unknown"
  expect_error(gold_dictionary(lookup), "no known topic")
})

test_that("conform_gold() orders, fills and casts columns to the dictionary", {
  x <- dplyr::tibble(
    trust_code = "RAL", date = as.Date("2024-11-25"), season = "2024-25", year_end = 2025,
    region = "London", ga_adult_beds_open = 3
  )
  out <- conform_gold(x, "beds_daily")
  dict <- gold_dictionary()
  expect_named(out, dict$column[dict$table == "beds_daily"])
  expect_type(out$year_end, "integer")
  expect_type(out$ga_adult_beds_open, "integer")
  expect_true(is.na(out$ga_total_beds_open))
  expect_type(out$ga_total_beds_open, "integer")

  expect_error(conform_gold(dplyr::mutate(x, stray = 1), "beds_daily"), "not in the gold")
  expect_error(conform_gold(dplyr::mutate(x, ga_adult_beds_open = 1.5), "beds_daily"),
               "whole numbers")
  expect_error(conform_gold(x, "no_such_table"), "not a gold table")
})

test_that("build_gold_season() shapes trust, region and England tables", {
  gold <- build_gold_season(gold_silver_fixture(), gold_footnotes_fixture())
  expect_equal(gold$season, "2024-25")
  expect_equal(gold$year_end, 2025L)
  partitioned <- gold_tables()$table[gold_tables()$partitioned]
  expect_named(gold$tables, partitioned)

  beds <- gold$tables$beds_daily
  expect_equal(nrow(beds), 6L)
  expect_equal(beds$ga_adult_beds_open, rep(10L, 6))
  expect_true(all(is.na(beds$ga_total_beds_open)))
  expect_false(is.unsorted(beds$date))

  region <- gold$tables$region_daily
  london <- region[region$region == "London", ]
  expect_equal(london$n_trusts, c(2L, 2L))
  expect_equal(london$ga_adult_beds_open, c(20L, 20L))
  # Day 1: RAP missing, so only RAL counts. Day 2: every London trust missing, so NA.
  expect_equal(london$flu_ga_beds_occupied, c(10L, NA))
  expect_equal(region$ae_closures[region$region == "South West"], c(10L, 10L))

  england <- gold$tables$england_daily
  expect_equal(england$aggregate, rep("all_acute_trusts", 2))
  expect_equal(england$ga_adult_beds_open, c(30L, 30L))

  expect_equal(gold$tables$trust_seasons$trust_code, c("RAL", "RAP", "RH5"))
  # Footnotes keep their source order; numbers restart on each sheet, so they are not keys.
  notes <- gold$tables$footnotes
  expect_equal(notes$text, c("second", "first on another sheet"))
  expect_equal(notes$footnote_id, 1:2)
  expect_type(notes$footnote_no, "integer")
})

test_that("a season without total G&A beds gets them as adult plus paediatric", {
  s <- gold_silver_fixture()
  paed <- s$trust[s$trust$metric == "ga_adult_beds_open", ]
  paed$metric <- "ga_paed_beds_open"
  paed$value <- 2
  paed$value[paed$trust_code == "RAP"] <- NA # no paediatric beds: total is adult alone
  s$trust <- dplyr::bind_rows(s$trust, paed)
  eng <- s$england[s$england$metric == "ga_adult_beds_open", ]
  eng$metric <- "ga_paed_beds_open"
  eng$value <- 4
  s$england <- dplyr::bind_rows(s$england, eng)

  gold <- build_gold_season(s, gold_footnotes_fixture())
  beds <- gold$tables$beds_daily
  expect_equal(beds$ga_total_beds_open, ifelse(beds$trust_code == "RAP", 10L, 12L))
  # Only open beds have both parts, so void and occupied totals stay missing.
  expect_true(all(is.na(beds$ga_total_beds_occupied)))
  region <- gold$tables$region_daily
  expect_equal(region$ga_total_beds_open[region$region == "London"], c(22L, 22L))
  expect_equal(unique(gold$tables$england_daily$ga_total_beds_open), 34L)

  # A season that publishes a total keeps it.
  total <- s$trust[s$trust$metric == "ga_adult_beds_open", ]
  total$metric <- "ga_total_beds_open"
  total$value <- 99
  s$trust <- dplyr::bind_rows(s$trust, total)
  gold <- build_gold_season(s, gold_footnotes_fixture())
  expect_equal(unique(gold$tables$beds_daily$ga_total_beds_open), 99L)
})

test_that("build_gold_season() wants exactly one season", {
  s <- gold_silver_fixture()
  s$trust$year_end[[1]] <- 2024L
  expect_error(build_gold_season(s, gold_footnotes_fixture()), "exactly one season")
})

test_that("gold files round-trip with their types, and rewrite identically", {
  fx <- gold_files_fixture()
  expect_true(file.exists(file.path(fx$dir, "beds_daily", "season=2024-25.parquet")))
  expect_true(file.exists(file.path(fx$dir, "trusts.parquet")))
  tables <- read_gold(fx$files)
  expect_setequal(names(tables), setdiff(gold_tables()$table, "validation"))
  expect_s3_class(tables$beds_daily$date, "Date")
  expect_type(tables$beds_daily$ga_adult_beds_open, "integer")
  expect_type(tables$dictionary$key, "logical")
  expect_s3_class(tables$trusts$merged_on, "Date")

  before <- tools::md5sum(fx$files)
  gold_files_fixture(fx$dir)
  expect_equal(tools::md5sum(fx$files), before)
})

test_that("the manifest lists seasons and files with checksums and row counts", {
  fx <- gold_files_fixture()
  seasons <- dplyr::tibble(
    season = c("2023-24", "2024-25"), year_end = c(2024L, 2025L),
    period_start = as.Date(c("2023-11-27", "2024-11-25")),
    period_end = as.Date(c("2024-03-31", "2025-03-30")),
    published = as.Date(c(NA, "2025-04-03")),
    source_url = c("https://example.org/a.xlsx", "https://example.org/b.xlsx")
  )
  path <- write_gold_manifest(fx$dir, fx$files, seasons,
                              built_at = as.POSIXct("2025-04-04 09:00:00", tz = "UTC"))
  m <- jsonlite::read_json(path)
  expect_equal(m$pipeline_version, pipeline_version())
  expect_equal(m$built_at, "2025-04-04T09:00:00Z")
  # Seasons without files are left out.
  expect_length(m$seasons, 1L)
  s <- m$seasons[[1]]
  expect_equal(s$season, "2024-25")
  expect_equal(s$published, "2025-04-03")
  expect_equal(s$source_url, "https://example.org/b.xlsx")
  beds <- s$files$beds_daily
  expect_equal(beds$path, "beds_daily/season=2024-25.parquet")
  expect_equal(beds$rows, 6L)
  expect_equal(beds$md5, unname(tools::md5sum(file.path(fx$dir, beds$path))))
  expect_setequal(names(m$tables), c("trusts", "validation_issues", "dictionary", "tables"))

  expect_error(write_gold_manifest(fx$dir, fx$files, seasons[1, ]), "no row for season")
  outside <- withr::local_tempfile(fileext = ".parquet")
  file.copy(fx$files[[1]], outside)
  expect_error(write_gold_manifest(fx$dir, outside, seasons), "not in")
})

test_that("gold checks pass on clean tables and stop on broken ones", {
  fx <- gold_files_fixture()
  tables <- read_gold(fx$files)
  report <- check_validation(interrogate_gold(tables))
  expect_true(all(report$passed))

  fails <- function(gold, pattern) {
    expect_error(check_validation(interrogate_gold(gold)), pattern,
                 class = "uec_validation_error")
  }
  g <- tables
  g$beds_daily <- dplyr::bind_rows(g$beds_daily, g$beds_daily[1, ])
  fails(g, "is unique")

  g <- tables
  g$illness_daily$flu_ga_beds_occupied[[1]] <- -1L
  fails(g, "non-negative")

  g <- tables
  g$region_daily$n_trusts <- as.double(g$region_daily$n_trusts)
  fails(g, "columns and types")

  g <- tables
  g$ae_daily$stray <- 1L
  fails(g, "columns and types")

  g <- tables
  g$beds_daily <- g$beds_daily[0, ]
  fails(g, "enough rows")

  g <- tables
  g$england_daily <- g$england_daily[rev(seq_len(nrow(g$england_daily))), ]
  fails(g, "sorted by date")

  g <- tables
  g$beds_daily$trust_code[[1]] <- "ZZZ"
  fails(g, "trusts table")
})

test_that("the validation table records both stages", {
  fx <- gold_files_fixture()
  gold_v <- interrogate_gold(read_gold(fx$files))
  silver_v <- gold_v
  silver_v$stage <- "silver"
  path <- write_gold_validation(list(silver_v, gold_v), fx$dir)
  out <- nanoparquet::read_parquet(path)
  expect_setequal(out$stage, c("silver", "gold"))
  expect_type(out$passed, "logical")
  expect_error(write_gold_validation(list(1), fx$dir), "must be the object")
  silver_v$stage <- NULL
  expect_error(write_gold_validation(list(silver_v, gold_v), fx$dir), "no stage")
})

test_that("the 2024-25 sample workbook builds valid gold", {
  bronze <- sample_bronze()
  silver <- tidy_sitrep_cells(bronze$cells)
  gold <- build_gold_season(silver, tidy_sitrep_footnotes(bronze$footnotes, silver$trust))
  dir <- withr::local_tempdir()
  files <- c(
    write_gold_season(gold, dir),
    write_gold_shared(
      build_trust_dim(gold$tables$trust_seasons), dir, find_gold_issues(gold$tables)
    )
  )
  tables <- read_gold(files)
  report <- check_validation(interrogate_gold(tables))
  expect_true(all(report$passed))

  # Region sums add up to the trust totals for a fully reported metric.
  beds <- tables$beds_daily
  day <- beds$date[[1]]
  expect_equal(
    sum(tables$region_daily$ga_adult_beds_open[tables$region_daily$date == day], na.rm = TRUE),
    sum(beds$ga_adult_beds_open[beds$date == day], na.rm = TRUE)
  )
  expect_gt(nrow(tables$footnotes), 0L)
})

test_that("find_gold_issues() lists occupied beds over open, and trust sums unlike England", {
  gold <- build_gold_season(gold_silver_fixture(), gold_footnotes_fixture())$tables
  expect_equal(nrow(find_gold_issues(gold)), 0L)

  day <- as.Date("2024-11-25")
  gold$beds_daily$ga_adult_beds_occupied[
    gold$beds_daily$trust_code == "RAL" & gold$beds_daily$date == day
  ] <- 11L
  gold$england_daily$ga_adult_beds_open[gold$england_daily$date == day] <- 100L
  out <- find_gold_issues(gold)
  expect_equal(out$check, c("occupied_exceeds_open", "trust_sum_vs_england"))
  expect_equal(out$trust_code, c("RAL", NA))
  expect_equal(out$region, c("London", NA))
  expect_equal(out$metrics,
               c("ga_adult_beds_open; ga_adult_beds_occupied", "ga_adult_beds_open"))
  expect_equal(out$value, c(11, 30))
  expect_equal(out$limit, c(10, 100))

  expect_error(find_gold_issues(list()), "must hold the tables")
})
