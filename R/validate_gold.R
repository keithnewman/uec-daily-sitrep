#' Validate the gold tables before they are published
#'
#' @description
#' `interrogate_gold()` runs [pointblank][pointblank::create_agent] checks over
#' the gold tables, as read back from their Parquet files with [read_gold()],
#' so the checks see exactly what will be published. The result works with
#' [write_validation_report()] and [check_validation()], like the silver
#' checks.
#'
#' Every gold check is a hard check: a failure stops the pipeline before
#' anything is published.
#'
#' * Every table in [gold_tables()] is present, with exactly the columns and
#'   types in [gold_dictionary()].
#' * Every partitioned table has at least its minimum number of rows
#'   (`min_rows` in [gold_tables()]) for every season, and is sorted by date
#'   within each season. Shared tables have at least their minimum rows.
#' * Key columns are not missing, and the key is unique.
#' * Metric values are non-negative or missing.
#' * Trust codes are in the `trusts` table, and so are merger successors.
#'
#' @param gold A named list of gold tables, as returned by [read_gold()].
#' @param dictionary The gold data dictionary.
#' @return A `uec_validation` object; see [interrogate_silver()].
#' @seealso [validate_silver()] for the report and check functions.
#' @export
#' @examples
#' f <- system.file("extdata", "Web-File-Timeseries-UEC-Daily-SitRep.xlsx",
#'                  package = "uec.daily.sitrep")
#' if (nzchar(f)) {
#'   bronze <- read_sitrep_workbook(f, year_end = 2025)
#'   silver <- tidy_sitrep_cells(bronze$cells)
#'   gold <- build_gold_season(silver, tidy_sitrep_footnotes(bronze$footnotes, silver$trust))
#'   dir <- tempfile()
#'   files <- c(
#'     write_gold_season(gold, dir),
#'     write_gold_shared(
#'       build_trust_dim(gold$tables$trust_seasons), dir, find_gold_issues(gold$tables)
#'     )
#'   )
#'   check_validation(interrogate_gold(read_gold(files)))
#' }
interrogate_gold <- function(gold, dictionary = gold_dictionary()) {
  if (!is.list(gold) || is.data.frame(gold) || is.null(names(gold))) {
    cli::cli_abort("{.var gold} must be the named list of tables returned by {.fn read_gold}.")
  }
  log_info("Validating gold ({length(gold)} table{?s}).")
  tables <- gold_tables()
  # The validation table is written after these checks, so it isn't expected here.
  tables <- tables[tables$table != "validation", ]
  dictionary <- dictionary[dictionary$table %in% tables$table, ]
  present <- intersect(tables$table, names(gold))

  agents <- list(
    pointblank::create_agent(
      gold_schema_diff(gold, dictionary), tbl_name = "schema", label = "Gold schema"
    ) |>
      pointblank::col_vals_expr(
        expr = ~ actual == expected,
        label = "every table has exactly the dictionary's columns and types"
      ),
    pointblank::create_agent(
      gold_row_counts(gold, tables), tbl_name = "row_counts", label = "Gold row counts"
    ) |>
      pointblank::col_vals_expr(
        expr = ~ rows >= min_rows,
        label = "each table (and each season of a partitioned table) has enough rows"
      ) |>
      pointblank::col_vals_expr(
        expr = ~ sorted, label = "partitioned tables are sorted by date within each season"
      )
  )

  trust_codes <- if ("trusts" %in% present) gold$trusts$trust_code else character()
  for (tbl in present) {
    x <- gold[[tbl]]
    cols <- dictionary[dictionary$table == tbl, ]
    keys <- intersect(cols$column[cols$key], names(x))
    metrics <- intersect(cols$column[cols$metric], names(x))
    label <- paste0(
      "Gold table ", tbl,
      if (tables$partitioned[tables$table == tbl]) " (all seasons)" else ""
    )
    if (length(metrics) > 0L) {
      x$.min_metric <- do.call(pmin, c(unname(as.list(x[metrics])), na.rm = TRUE))
    }
    agent <- pointblank::create_agent(x, tbl_name = tbl, label = label)
    if (length(keys) > 0L) {
      agent <- agent |>
        pointblank::col_vals_not_null(
          columns = dplyr::all_of(keys), label = "keys are not missing"
        ) |>
        pointblank::rows_distinct(
          columns = dplyr::all_of(keys),
          label = paste0("(", paste(keys, collapse = ", "), ") is unique")
        )
    }
    if (length(metrics) > 0L) {
      agent <- pointblank::col_vals_gte(
        agent, columns = ".min_metric", value = 0, na_pass = TRUE,
        label = "metric values are non-negative or missing"
      )
    }
    if ("trust_code" %in% names(x) && tbl != "trusts") {
      # An England-level issue has no trust.
      allowed <- if (tbl == "validation_issues") c(trust_codes, NA) else trust_codes
      agent <- pointblank::col_vals_in_set(
        agent, columns = "trust_code", set = allowed,
        label = "trust codes are in the trusts table"
      )
    }
    if (tbl == "trusts" && "successor_code" %in% names(x)) {
      agent <- pointblank::col_vals_in_set(
        agent, columns = "successor_code", set = c(trust_codes, NA),
        label = "merger successors are in the trusts table"
      )
    }
    agents[[length(agents) + 1L]] <- agent
  }

  agents <- purrr::map(agents, \(a) strip_agent(pointblank::interrogate(a, progress = FALSE)))
  severity <- rep("stop", length(agents))
  partitioned <- intersect(present, tables$table[tables$partitioned])
  seasons <- sort(unique(unlist(purrr::map(gold[partitioned], "season"))))
  rows <- vapply(gold[present], nrow, integer(1))
  structure(
    list(
      title = "Gold validation report",
      stage = "gold",
      agents = agents,
      severity = severity,
      report = dplyr::bind_rows(purrr::map2(agents, severity, agent_report)),
      context = c(
        "Seasons" = paste(seasons, collapse = ", "),
        "Tables" = paste0(names(rows), " (", format(rows, big.mark = ",", trim = TRUE), " rows)",
                          collapse = ", ")
      ),
      created = Sys.time()
    ),
    class = "uec_validation"
  )
}

# One row per expected or actual column, with the expected and actual types ("missing" for a
# missing table or column, "none" for a column the dictionary doesn't have).
gold_schema_diff <- function(gold, dictionary) {
  expected <- dictionary[c("table", "column", "type")]
  names(expected)[3] <- "expected"
  actual <- purrr::imap(gold[intersect(names(gold), unique(dictionary$table))], \(x, tbl) {
    dplyr::tibble(table = tbl, column = names(x), actual = vapply(x, gold_type_of, character(1)))
  }) |>
    purrr::list_rbind()
  if (nrow(actual) == 0L) {
    actual <- dplyr::tibble(table = character(), column = character(), actual = character())
  }
  out <- dplyr::full_join(expected, actual, by = c("table", "column"))
  out$expected[is.na(out$expected)] <- "none"
  out$actual[is.na(out$actual)] <- "missing"
  out
}

gold_type_of <- function(x) {
  if (inherits(x, "Date")) {
    "date"
  } else if (is.character(x)) {
    "string"
  } else if (is.integer(x)) {
    "integer"
  } else if (is.logical(x)) {
    "boolean"
  } else {
    class(x)[[1]]
  }
}

# Rows per table, and per season for partitioned tables, with whether each season's rows are
# in date order. A season missing from a partitioned table gets 0 rows.
gold_row_counts <- function(gold, tables) {
  partitioned <- tables$table[tables$partitioned]
  seasons <- sort(unique(unlist(purrr::map(gold[intersect(names(gold), partitioned)], "season"))))
  purrr::map(seq_len(nrow(tables)), \(i) {
    tbl <- tables$table[[i]]
    x <- gold[[tbl]]
    if (!tables$partitioned[[i]]) {
      return(dplyr::tibble(
        table = tbl, season = NA_character_, rows = if (is.null(x)) 0L else nrow(x),
        min_rows = tables$min_rows[[i]], sorted = TRUE
      ))
    }
    dplyr::tibble(
      table = tbl,
      season = seasons,
      rows = vapply(seasons, \(s) sum(x$season == s), integer(1), USE.NAMES = FALSE),
      min_rows = tables$min_rows[[i]],
      sorted = vapply(seasons, \(s) {
        !"date" %in% names(x) || !is.unsorted(x$date[x$season == s], na.rm = TRUE)
      }, logical(1), USE.NAMES = FALSE)
    )
  }) |>
    purrr::list_rbind()
}
