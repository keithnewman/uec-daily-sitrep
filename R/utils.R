check_columns <- function(x, cols, arg) {
  missing <- setdiff(cols, names(x))
  if (!is.data.frame(x) || length(missing) > 0L) {
    cli::cli_abort(
      "{.var {arg}} must be a data frame with {length(missing)} column{?s} {.val {missing}}."
    )
  }
  invisible(TRUE)
}
