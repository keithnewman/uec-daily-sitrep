#' Gold data dictionary
#'
#' @description
#' `gold_dictionary()` describes every column of every gold table: its type,
#' whether it is part of the table's unique key, and what it holds.
#'
#' @details
#' The dictionary is built from three hand-maintained, version-controlled
#' files in `inst/extdata/`:
#'
#' * `gold_tables.csv` lists the tables, whether they are written one file
#'   per season (`partitioned`), the fewest rows each file may have, and which
#'   metric topics (`beds`, `illness`, `ae`) become columns.
#' * `gold_schema.csv` lists the non-metric columns of each table.
#' * `metric_lookup.csv` gives every metric a `topic`. Each metric becomes an
#'   integer column, named after the metric, in every table that includes its
#'   topic, in the order of the lookup.
#'
#' Types are `string`, `integer`, `date` and `boolean`. Every gold table is
#' made to match the dictionary before it is written, so each season's file
#' has the same columns even when a season lacks some metrics (their columns
#' are then all missing).
#'
#' @param lookup The metric lookup table. Defaults to the one shipped with the
#'   package.
#' @return A tibble with columns `table`, `column`, `type`, `key`, `metric`
#'   (whether the column is a metric from the workbook) and `description`, in
#'   table and column order.
#' @seealso [gold_tables()], [build_gold_season()]
#' @export
#' @examples
#' gold_dictionary()
gold_dictionary <- function(lookup = metric_lookup()) {
  check_columns(lookup, c("metric", "description", "topic"), "lookup")
  tables <- gold_tables()
  schema <- read_extdata_csv("gold_schema.csv")
  schema$key <- as.logical(schema$key)
  schema$metric <- FALSE

  metrics <- dplyr::distinct(lookup[c("metric", "description", "topic")])
  if (anyDuplicated(metrics$metric)) {
    dup <- unique(metrics$metric[duplicated(metrics$metric)])
    cli::cli_abort(
      paste(
        "{cli::qty(dup)}Metric{?s} {.val {dup}} {?has/have} more than one description",
        "or topic in the lookup."
      )
    )
  }
  topics <- unique(unlist(split_list(tables$metrics)))
  bad <- metrics$metric[!metrics$topic %in% topics]
  if (length(bad) > 0L) {
    cli::cli_abort(c(
      "{cli::qty(bad)}Metric{?s} {.val {bad}} {?has/have} no known topic.",
      "i" = paste(
        "Set {.field topic} in {.file inst/extdata/metric_lookup.csv} to one of",
        "{.or {.val {topics}}}."
      )
    ))
  }

  out <- purrr::map(tables$table, \(tbl) {
    cols <- schema[schema$table == tbl, ]
    wanted <- split_list(tables$metrics[tables$table == tbl])[[1]]
    m <- metrics[metrics$topic %in% wanted, ]
    m <- m[order(match(m$topic, wanted)), ]
    dplyr::bind_rows(
      cols,
      dplyr::tibble(
        table = tbl, column = m$metric, type = "integer", key = FALSE,
        metric = TRUE, description = m$description
      )
    )
  }) |>
    purrr::list_rbind()

  bad <- setdiff(out$type, names(gold_types))
  if (length(bad) > 0L) {
    cli::cli_abort(
      "Unknown column type{?s} {.val {bad}} in {.file inst/extdata/gold_schema.csv}."
    )
  }
  if (anyDuplicated(out[c("table", "column")])) {
    cli::cli_abort("The gold dictionary has a duplicated column.")
  }
  out[c("table", "column", "type", "key", "metric", "description")]
}

#' Gold tables
#'
#' @description
#' `gold_tables()` lists the gold tables, from `inst/extdata/gold_tables.csv`.
#'
#' @return A tibble with columns `table`, `partitioned` (`TRUE` for tables
#'   written one file per season), `min_rows` (the fewest rows a file may
#'   have), `metrics` (metric topics included as columns, separated by
#'   `"; "`) and `description`.
#' @seealso [gold_dictionary()]
#' @export
#' @examples
#' gold_tables()
gold_tables <- function() {
  out <- read_extdata_csv("gold_tables.csv")
  out$partitioned <- as.logical(out$partitioned)
  out$min_rows <- as.integer(out$min_rows)
  out
}

# The per-trust metric tables (beds_daily, illness_daily, ...): partitioned tables keyed by
# trust code that hold metric columns. Found from the dictionary, so a table added there for a
# new topic is built and checked like the others.
gold_trust_tables <- function(tables = gold_tables()) {
  schema <- read_extdata_csv("gold_schema.csv")
  keyed <- unique(schema$table[schema$column == "trust_code" & as.logical(schema$key)])
  tables$table[tables$partitioned & nzchar(tables$metrics) & tables$table %in% keyed]
}

# The version of the gold processing. Bump it by hand whenever the gold output would change
# for the same input (processing, lookup tables or schema), so that cached seasons rebuild.
pipeline_version <- function() {
  "4"
}

# R prototypes of the dictionary types.
gold_types <- list(
  string = character(),
  integer = integer(),
  date = as.Date(character()),
  boolean = logical()
)

# Splits "a; b" lists, giving character(0) for an empty string.
split_list <- function(x) {
  purrr::map(x, \(v) {
    if (is.na(v) || !nzchar(v)) character() else strsplit(v, "; ", fixed = TRUE)[[1]]
  })
}

# Makes `x` match the dictionary for `table`: columns in dictionary order, missing ones added
# as all-missing, and each column cast to its type. Columns not in the dictionary are an error,
# so nothing is dropped silently, as are values that would change on casting.
conform_gold <- function(x, table, dictionary = gold_dictionary()) {
  cols <- dictionary[dictionary$table == table, ]
  if (nrow(cols) == 0L) {
    cli::cli_abort("{.val {table}} is not a gold table.")
  }
  extra <- setdiff(names(x), cols$column)
  if (length(extra) > 0L) {
    cli::cli_abort(
      paste(
        "{cli::qty(extra)}Column{?s} {.val {extra}} of {.val {table}} {?is/are} not in the",
        "gold dictionary."
      )
    )
  }
  out <- purrr::map2(cols$column, cols$type, \(col, type) {
    if (!col %in% names(x)) {
      return(rep(gold_types[[type]][NA_integer_], nrow(x)))
    }
    cast_gold(x[[col]], type, paste0(table, "$", col))
  })
  dplyr::as_tibble(stats::setNames(out, cols$column))
}

cast_gold <- function(v, type, where) {
  out <- switch(
    type,
    string = as.character(v),
    integer = {
      if (is.numeric(v) && any(!is.na(v) & (v != round(v) | abs(v) > .Machine$integer.max))) {
        cli::cli_abort("{.var {where}} has values that are not whole numbers.")
      }
      suppressWarnings(as.integer(v))
    },
    date = as.Date(v),
    boolean = as.logical(v)
  )
  if (sum(is.na(out)) != sum(is.na(v))) {
    cli::cli_abort("Can't convert every value of {.var {where}} to {type}.")
  }
  out
}
