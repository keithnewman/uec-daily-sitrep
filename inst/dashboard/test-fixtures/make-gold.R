# Writes a tiny synthetic gold directory to inst/dashboard/test-fixtures/gold/ for the
# dashboard's app tests, so they run in CI without the pipeline's real output. It goes
# through the package's own gold builders and writers, so the files have exactly the
# gold schema. Re-run it after a gold schema change (src/fixture.test.ts checks this):
#
#   Rscript inst/dashboard/test-fixtures/make-gold.R    # from the repository root
#
# What it holds, and the dashboard behaviour each part exercises:
# * Three short seasons (2023-24, 2024-25, 2025-26), so the legend has a season that is
#   off by default, and the current season's last day has week- and year-earlier figures.
# * London: RAL, plus RAP until 2024-25. RAP merged into RAL (trust_mergers.csv), so RAL
#   gets a merger note and RAP is not offered in the Area picker.
# * South West: RH5, which never reports RSV or paediatric intensive care ("No figures
#   reported").
# * RAL doesn't report on 10 Dec 2025, so its line has a gap.
# * A&E: RH5 closes once on 2 Dec 2025 and RAL once on 5 Dec 2023; RAL diverts every fourth day.
# * RH5 reports more occupied than open beds on 1 Dec 2023, for the data-quality warning.
#   2023-24 is off by default, so it only shows once that season is switched on.
# * COVID-19 beds and staff absences are published in the current season only (as in the
#   real data, from 2026-27), so earlier seasons have no line and staff_daily no rows.
# Values follow simple formulas (d is the day number within the season, from 0), so tests
# can state the figures they expect.
pkgload::load_all(".", quiet = TRUE)

out <- "inst/dashboard/test-fixtures/gold"
unlink(out, recursive = TRUE)

seasons <- dplyr::tibble(
  season = c("2023-24", "2024-25", "2025-26"),
  year_end = 2024:2026,
  period_start = as.Date(c("2023-11-27", "2024-11-25", "2025-11-24")),
  period_end = as.Date(c("2023-12-17", "2024-12-22", "2025-12-14")),
  published = as.Date(c("2024-04-11", "2025-04-10", "2025-12-18")),
  source_url = "https://example.org/synthetic-test-fixture.xlsx"
)

trusts <- dplyr::tibble(
  trust_code = c("RAL", "RAP", "RH5"),
  trust_name = c(
    "Royal Free London NHS Foundation Trust",
    "North Middlesex University Hospital NHS Trust",
    "Somerset NHS Foundation Trust"
  ),
  region = c("London", "London", "South West"),
  last_year_end = c(2026L, 2025L, 2026L),
  open = c(900, 400, 700)
)

# One trust's metrics for one season, as a function of the day number d.
trust_metrics <- function(t, s, d) {
  na_if_rh5 <- function(x) if (t$trust_code == "RH5") NA_real_ else x
  dplyr::tibble(
    ga_total_beds_open = t$open + 10 * s,
    ga_total_beds_occupied = t$open + 10 * s - 80 + 2 * d,
    ga_total_beds_void = 5 + d %% 3,
    # RH5's core and escalation beds fall 5 short of its open beds in 2025-26, as many
    # trusts' do in the real data ("other / unexplained" on the Beds view).
    ga_total_core_beds_open =
      t$open + 10 * s - 20 - d %% 4 - if (t$trust_code == "RH5" && s == 2) 5 else 0,
    ga_total_escalation_beds_open = 20 + d %% 4,
    # Paediatric: 100 open, 60 + d occupied, 1 void; adult is the rest of the total.
    ga_adult_beds_open = t$open + 10 * s - 100,
    ga_adult_beds_occupied = t$open + 10 * s - 140 + d,
    ga_adult_beds_void = 4 + d %% 3,
    ga_adult_core_beds_open = t$open + 10 * s - 120 - d %% 4,
    ga_adult_escalation_beds_open = 20 + d %% 4,
    ga_paed_beds_open = 100,
    ga_paed_beds_occupied = 60 + d,
    ga_paed_beds_void = 1,
    cc_adult_beds_open = 40,
    cc_adult_beds_occupied = 30 + d %% 8,
    picu_beds_open = na_if_rh5(10),
    picu_beds_occupied = na_if_rh5(6 + d %% 3),
    nicu_cots_open = 30,
    nicu_cots_occupied = 20 + d %% 5,
    flu_ga_beds_occupied = 5 * s + d,
    flu_cc_beds_occupied = 1 + d %% 2,
    noro_adult_beds_closed = d %% 5,
    noro_adult_beds_closed_unoccupied = d %% 5 %/% 2,
    noro_paed_beds_closed = d %% 2,
    noro_paed_beds_closed_unoccupied = 0,
    rsv_paed_beds_closed = na_if_rh5(2 + d %% 3),
    long_stay_7_days = 300 + d,
    long_stay_14_days = 200 + d,
    long_stay_21_days = 100 + d,
    rsv_paed_beds_closed_unoccupied = na_if_rh5(d %% 2),
    ae_closures = 0,
    ae_diverts = if (t$trust_code == "RAL") as.numeric(d %% 4 == 0) else 0,
    covid_beds_occupied = 10 + d %% 6,
    staff_absences = 50 + 2 * d
  )
}

# Metrics first published in the current season.
new_metrics <- c("covid_beds_occupied", "staff_absences")

lookup <- metric_lookup()
sheet_of <- stats::setNames(lookup$sheet_std, lookup$metric)

sum_or_na <- function(x) if (all(is.na(x))) NA_real_ else sum(x, na.rm = TRUE)

silver_season <- function(i) {
  s <- seasons[i, ]
  dates <- seq(s$period_start, s$period_end, by = "day")
  live <- trusts[trusts$last_year_end >= s$year_end, ]
  trust <- purrr::map(seq_len(nrow(live)), \(j) {
    t <- live[j, ]
    m <- trust_metrics(t, i - 1, seq_along(dates) - 1)
    m$date <- dates
    tidyr::pivot_longer(m, -"date", names_to = "metric", values_to = "value") |>
      dplyr::mutate(trust_code = t$trust_code, trust_name = t$trust_name, region = t$region)
  }) |>
    purrr::list_rbind()
  if (i < nrow(seasons)) trust <- trust[!trust$metric %in% new_metrics, ]
  gap <- trust$trust_code == "RAL" & trust$date == as.Date("2025-12-10")
  trust$value[gap] <- NA
  closed <- trust$metric == "ae_closures" & (
    (trust$trust_code == "RH5" & trust$date == as.Date("2025-12-02")) |
      (trust$trust_code == "RAL" & trust$date == as.Date("2023-12-05"))
  )
  trust$value[closed] <- 1
  over <- trust$trust_code == "RH5" & trust$date == as.Date("2023-12-01") &
    trust$metric == "ga_total_beds_occupied"
  trust$value[over] <- 705
  trust$season <- s$season
  trust$year_end <- s$year_end
  trust$sheet <- unname(sheet_of[trust$metric])
  england <- dplyr::summarise(
    trust,
    dplyr::across("value", sum_or_na),
    .by = c("season", "year_end", "date", "sheet", "metric")
  )
  england$aggregate <- "all_acute_trusts"
  list(trust = trust, england = england)
}

footnotes <- dplyr::tibble(
  season = seasons$season,
  year_end = seasons$year_end,
  footnote_no = "1",
  text = "Synthetic test data: not real figures.",
  sheets = "Total G&A beds",
  trust_codes = ""
)

files <- purrr::map(seq_len(nrow(seasons)), \(i) {
  write_gold_season(build_gold_season(silver_season(i), footnotes), out)
}) |>
  unlist()
season_gold <- read_gold(files)
files <- c(files, write_gold_shared(
  build_trust_dim(season_gold$trust_seasons), out, find_gold_issues(season_gold)
))
# The fixture must pass the same checks as real gold. Its gold checks stand in for
# validation.parquet's summary of the silver and gold checks.
gold_checks <- interrogate_gold(read_gold(files))
invisible(check_validation(gold_checks))
files <- c(files, write_gold_validation(gold_checks, out))
invisible(write_gold_manifest(
  out, files, seasons, built_at = as.POSIXct("2025-12-18 12:00:00", tz = "UTC")
))
cli::cli_alert_success("Wrote {length(files) + 1} files to {.path {out}}.")
