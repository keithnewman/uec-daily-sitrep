#' Validate the silver tables before they move on to gold
#'
#' @description
#' Runs [pointblank][pointblank::create_agent] checks over the silver tables,
#' optionally writes an HTML report of the results, and stops if a hard check
#' fails.
#'
#' * `validate_silver()` does all three steps.
#' * `interrogate_silver()` runs the checks and returns the results without
#'   warning or stopping.
#' * `write_validation_report()` writes those results as a self-contained HTML
#'   page: a summary table of every check, then pointblank's detailed report
#'   for each table checked, with downloadable CSV extracts of failing rows.
#' * `check_validation()` warns about failed soft checks and stops on failed
#'   hard checks.
#'
#' In the pipeline these are separate targets, so the report is written even
#' when validation fails.
#'
#' There are two kinds of check:
#'
#' * **Hard checks** stop the pipeline. If any fails, `check_validation()`
#'   throws an error of class `uec_validation_error` listing the failed
#'   checks; the summary is attached to the condition as `report`.
#'   - The key columns are not missing.
#'   - `(season, date, trust_code, metric)` is unique (and
#'     `(season, date, aggregate, metric)` for the England table).
#'   - Values are non-negative whole numbers, or missing.
#'   - Dates fall within the period stated in the workbook.
#'   - Trust codes are 3 to 5 capital letters or digits, and are in the trust
#'     dimension table. The dimension table has one row per trust code, and
#'     every merger successor is itself a known trust.
#' * **Soft checks** only warn, and are recorded in the report.
#'   - Occupied beds do not exceed open beds (for each open/occupied pair of
#'     metrics).
#'   - The sum over trusts is within `tolerance` of the England "All Acute
#'     Trusts" aggregate, for each season, date and metric.
#'   - One-day glitches: no trust reports 0 for one day between non-zero days,
#'     and no trust's figure jumps up or down for one day only (see below).
#'
#' @section One-day glitches:
#' These catch figures that are very likely typing or upload errors, such as a
#' trust reporting 0 patients staying 7 days or more on one day, between 535
#' and 504 on the days either side (R0D, 19 February 2022), or 0 open adult
#' G&A beds between 995 and 994 (RYJ, 8 March 2022, which drops London's total
#' by about 1,000 for the day). Each trust's figures for one metric in one
#' season form a series; missing values are skipped. A figure fails when:
#'
#' * it differs from the figures reported just before and just after it, in
#'   the same direction, by more than 10 and by more than half of each;
#' * the median of the 3 figures reported on each side of it (at least 4 of
#'   them) is at least 20, so small, noisy counts are left alone;
#' * it differs from that median by more than 10, by more than half of it, and
#'   by more than 5 times the figures' median absolute deviation, so figures
#'   that really do swing from day to day, such as escalation beds or ward
#'   closures, are left alone.
#'
#' A failure is reported as an isolated zero when the figure is 0, and as a
#' one-day spike otherwise. Like every soft check, these flag figures but never
#' change them. They appear only in the validation report and summary, not in
#' [find_gold_issues()], so the dashboard doesn't show a warning for them.
#'
#' @param silver The list returned by [tidy_sitrep_cells()], with elements
#'   `trust` and `england`.
#' @param trusts The trust dimension table from [build_trust_dim()].
#' @param periods The workbook periods from [sitrep_periods()].
#' @param tolerance Relative tolerance for the trust-sum check. Differences of
#'   up to 1 are always allowed.
#' @param report_file Path of an HTML report to write, or `NULL` for none.
#' @param validation The object returned by `interrogate_silver()` or
#'   [interrogate_gold()].
#' @param path Path of the HTML file to write. Its directory is created if
#'   needed.
#' @return
#' * `validate_silver()` and `check_validation()` return a tibble with one row
#'   per check: `table`, `check`, `column`, `severity` (`"stop"` or `"warn"`),
#'   `n` (rows checked), `n_failed` and `passed`. A check that could not be
#'   evaluated has `passed = FALSE` and missing counts.
#' * `interrogate_silver()` returns a `uec_validation` object: a list with the
#'   interrogated pointblank `agents` (with the checked data removed, so it
#'   stays small), their `severity`, the summary `report`, a `title`, the
#'   `stage` (`"silver"`, or `"gold"` from [interrogate_gold()]), some
#'   `context` (seasons and row counts) and the time it was `created`.
#' * `write_validation_report()` returns `path`, so it can be used as a
#'   `format = "file"` target.
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   validate_silver(
#'     silver, build_trust_dim(silver$trust), sitrep_periods(bronze$cells),
#'     report_file = tempfile(fileext = ".html")
#'   )
#' }
validate_silver <- function(silver, trusts, periods, tolerance = 0.02, report_file = NULL) {
  validation <- interrogate_silver(silver, trusts, periods, tolerance)
  if (!is.null(report_file)) {
    write_validation_report(validation, report_file)
  }
  check_validation(validation)
}

#' @rdname validate_silver
#' @export
interrogate_silver <- function(silver, trusts, periods, tolerance = 0.02) {
  if (!is.list(silver) || !all(c("trust", "england") %in% names(silver))) {
    cli::cli_abort("{.var silver} must be the list returned by {.fn tidy_sitrep_cells}.")
  }
  check_columns(trusts, c("trust_code", "successor_code"), "trusts")
  check_columns(periods, c("year_end", "period_start", "period_end"), "periods")
  log_info("Validating silver ({format_n(nrow(silver$trust))} trust rows).")

  bounds <- periods[c("year_end", "period_start", "period_end")]
  trust <- dplyr::left_join(silver$trust, bounds, by = "year_end")
  england <- dplyr::left_join(silver$england, bounds, by = "year_end")
  merged <- trusts[!is.na(trusts$successor_code), ]

  hard <- list(
    pointblank::create_agent(trust, tbl_name = "trust", label = "Trust daily values") |>
      pointblank::col_vals_not_null(
        columns = c("year_end", "date", "region", "trust_code", "trust_name", "metric"),
        label = "keys are not missing"
      ) |>
      pointblank::rows_distinct(
        columns = c("year_end", "date", "trust_code", "metric"),
        label = "(season, date, trust_code, metric) is unique"
      ) |>
      value_checks() |>
      pointblank::col_vals_regex(
        columns = "trust_code", regex = "^[A-Z0-9]{3,5}$",
        label = "trust codes are 3 to 5 capital letters or digits"
      ) |>
      pointblank::col_vals_in_set(
        columns = "trust_code", set = trusts$trust_code,
        label = "trust codes are in the trust dimension"
      ),
    pointblank::create_agent(england, tbl_name = "england", label = "England aggregates") |>
      pointblank::col_vals_not_null(
        columns = c("year_end", "date", "aggregate", "metric"), label = "keys are not missing"
      ) |>
      pointblank::rows_distinct(
        columns = c("year_end", "date", "aggregate", "metric"),
        label = "(season, date, aggregate, metric) is unique"
      ) |>
      value_checks(),
    pointblank::create_agent(trusts, tbl_name = "trusts", label = "Trust dimension") |>
      pointblank::rows_distinct(columns = "trust_code", label = "one row per trust code"),
    pointblank::create_agent(merged, tbl_name = "trust_mergers", label = "Trust mergers") |>
      pointblank::col_vals_in_set(
        columns = "successor_code", set = trusts$trust_code,
        label = "merger successors are in the trust dimension"
      )
  )

  soft <- list(
    pointblank::create_agent(
      open_occupied_pairs(silver$trust),
      tbl_name = "occupied_vs_open", label = "Occupied and open beds"
    ) |>
      pointblank::col_vals_expr(
        expr = ~ is.na(occupied) | is.na(open) | occupied <= open,
        label = "occupied beds do not exceed open beds"
      ),
    pointblank::create_agent(
      trust_sum_vs_england(silver$trust, silver$england, tolerance),
      tbl_name = "trust_sum_vs_england", label = "Sum of trusts against the England aggregate"
    ) |>
      pointblank::col_vals_expr(
        expr = ~ difference <= allowed,
        label = "sum of trusts matches the England aggregate"
      ),
    pointblank::create_agent(
      one_day_glitches(silver$trust),
      tbl_name = "one_day_glitches", label = "One-day glitches in each trust's figures"
    ) |>
      pointblank::col_vals_expr(
        expr = ~ !glitch | value != 0,
        label = "no isolated zero between non-zero days"
      ) |>
      pointblank::col_vals_expr(
        expr = ~ !glitch | value == 0,
        label = "no one-day spike or dip against the days around it"
      )
  )

  agents <- purrr::map(
    c(hard, soft),
    \(a) strip_agent(pointblank::interrogate(a, progress = FALSE))
  )
  severity <- rep(c("stop", "warn"), c(length(hard), length(soft)))
  seasons <- sort(unique(silver$trust$season))
  structure(
    list(
      title = "Silver validation report",
      stage = "silver",
      agents = agents,
      severity = severity,
      report = dplyr::bind_rows(purrr::map2(agents, severity, agent_report)),
      context = c(
        "Seasons" = paste(seasons, collapse = ", "),
        "Trust rows" = format(nrow(silver$trust), big.mark = ","),
        "England rows" = format(nrow(silver$england), big.mark = ","),
        "Trusts" = format(nrow(trusts), big.mark = ",")
      ),
      created = Sys.time()
    ),
    class = "uec_validation"
  )
}

#' @rdname validate_silver
#' @export
check_validation <- function(validation) {
  check_validation_object(validation)
  report <- validation$report
  failed <- report[!report$passed, ]
  title <- validation$title
  n_hard <- sum(failed$severity == "stop")
  n_soft <- sum(failed$severity == "warn")
  if (n_hard > 0L) {
    log_error("{title}: {n_hard} hard check{?s} failed; see the validation report.")
  } else if (n_soft > 0L) {
    log_warn(
      "{title}: {nrow(report) - n_soft} of {nrow(report)} checks passed; ",
      "{n_soft} soft check{?s} failed."
    )
  } else {
    log_success("{title}: all {nrow(report)} checks passed.")
  }
  if (any(failed$severity == "warn")) {
    warn <- failed[failed$severity == "warn", ]
    cli::cli_warn(c(paste0(validation$title, ": warnings"), report_bullets(warn, "!")))
  }
  if (any(failed$severity == "stop")) {
    stop <- failed[failed$severity == "stop", ]
    cli::cli_abort(
      c(paste0(validation$title, ": validation failed."), report_bullets(stop, "x")),
      class = "uec_validation_error",
      report = report
    )
  }
  report
}

# The value and date checks shared by the trust and England tables.
value_checks <- function(agent) {
  agent |>
    pointblank::col_vals_gte(
      columns = "value", value = 0, na_pass = TRUE, label = "values are non-negative or missing"
    ) |>
    pointblank::col_vals_expr(
      expr = ~ is.na(value) | value == round(value), label = "values are whole numbers or missing"
    ) |>
    pointblank::col_vals_expr(
      expr = ~ !is.na(period_start) & date >= period_start & date <= period_end,
      label = "dates fall within the workbook period"
    )
}

# One row per trust, day and open/occupied pair, e.g. `ga_adult_beds_open` and
# `ga_adult_beds_occupied` become the `open` and `occupied` columns for `ga_adult_beds`.
open_occupied_pairs <- function(trust) {
  x <- trust[stringr::str_detect(trust$metric, "_(open|occupied)$"), ]
  x$pair <- stringr::str_remove(x$metric, "_(open|occupied)$")
  x$kind <- stringr::str_extract(x$metric, "(open|occupied)$")
  pairs <- intersect(x$pair[x$kind == "open"], x$pair[x$kind == "occupied"])
  x <- x[x$pair %in% pairs, c("year_end", "date", "trust_code", "pair", "kind", "value")]
  # Duplicate keys are a hard failure elsewhere; keep the first so this check still runs.
  out <- tidyr::pivot_wider(
    x, names_from = "kind", values_from = "value", values_fn = \(v) v[[1]]
  )
  for (col in setdiff(c("open", "occupied"), names(out))) out[[col]] <- numeric()
  out
}

# Trust totals beside the England "All Acute Trusts" aggregate, with the allowed difference.
trust_sum_vs_england <- function(trust, england, tolerance) {
  totals <- dplyr::summarise(
    trust,
    trust_total = sum(.data$value, na.rm = TRUE),
    n_missing = sum(is.na(.data$value)),
    .by = c("year_end", "date", "metric")
  )
  eng <- england[england$aggregate == "all_acute_trusts" & !is.na(england$value), ]
  eng <- dplyr::select(eng, "year_end", "date", "metric", england = "value")
  out <- dplyr::inner_join(totals, eng, by = c("year_end", "date", "metric"))
  out$difference <- abs(out$trust_total - out$england)
  out$allowed <- pmax(1, tolerance * out$england)
  out
}

# Interrogated agents keep the checked table twice (`tbl` and, per step, `tbl_checked`).
# Dropping them keeps the stored result small; the pointblank report doesn't need them.
strip_agent <- function(agent) {
  agent$tbl <- NULL
  agent$validation_set$tbl_checked <- NULL
  agent
}

agent_report <- function(agent, severity) {
  vs <- agent$validation_set
  dplyr::tibble(
    table = agent$tbl_name,
    check = vs$label,
    column = vapply(vs$column, \(x) paste(unlist(x), collapse = ", "), character(1)),
    severity = severity,
    n = as.integer(vs$n),
    n_failed = as.integer(vs$n_failed),
    passed = !vs$eval_error & !is.na(vs$n_failed) & vs$n_failed == 0L
  )
}

# Bullets for cli; braces are escaped so that labels are never interpolated.
report_bullets <- function(rows, bullet) {
  text <- ifelse(
    is.na(rows$n_failed),
    sprintf("%s: %s (%s): could not be evaluated", rows$table, rows$check, rows$column),
    sprintf("%s: %s (%s): %d of %d rows failed", rows$table, rows$check, rows$column,
            rows$n_failed, rows$n)
  )
  text <- gsub("}", "}}", gsub("{", "{{", text, fixed = TRUE), fixed = TRUE)
  stats::setNames(text, rep(bullet, length(text)))
}
