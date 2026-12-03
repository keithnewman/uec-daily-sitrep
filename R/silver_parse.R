# Labels are compared in this form: curly quotes made straight, spacing squished and case
# folded, because NHS England changes the case of labels between seasons (2026-27's
# "Adult G&A beds open" was "Adult G&A Beds Open").
normalise_label <- function(x) {
  x <- stringr::str_replace_all(x, "[\u201c\u201d]", "\"")
  x <- stringr::str_replace_all(x, "[\u2018\u2019]", "'")
  stringr::str_to_lower(stringr::str_squish(x))
}

excel_date <- function(x) {
  as.Date(suppressWarnings(as.numeric(x)), origin = "1899-12-30")
}

parse_value <- function(x, where) {
  x <- stringr::str_trim(x)
  x[x == "-"] <- NA_character_
  num <- suppressWarnings(as.numeric(x))
  bad <- unique(x[!is.na(x) & is.na(num)])
  if (length(bad) > 0L) {
    cli::cli_abort(
      paste("{length(bad)} non-numeric value{?s} in", where, ": {.val {utils::head(bad, 5)}}.")
    )
  }
  num
}

# Turns ENGLAND (All Acute Trusts) into all_acute_trusts.
england_aggregate <- function(name) {
  x <- stringr::str_remove_all(name, "^ENGLAND\\s*\\(?|\\)\\s*$")
  x <- stringr::str_replace_all(stringr::str_to_lower(stringr::str_trim(x)), "[^a-z0-9]+", "_")
  x[x == ""] <- "england"
  x
}
