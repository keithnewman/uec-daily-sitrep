#' Pipeline log level
#'
#' @description
#' The pipeline reports its progress in log messages at five levels, from most
#' to least detailed: `"debug"`, `"info"`, `"success"`, `"warn"` and
#' `"error"`. Only messages at or above the current level are shown, and
#' `"off"` hides them all. The default is `"info"`.
#'
#' Set the level with the option `uec.daily.sitrep.log_level` or the
#' environment variable `UEC_LOG_LEVEL`. The option wins if both are set.
#' Case is ignored, and `"warning"` means `"warn"`. [run_pipeline()] passes the
#' level on to the pipeline's own R process through `UEC_LOG_LEVEL`, because
#' that process doesn't inherit options.
#'
#' Log messages are separate from R's warnings and errors. A problem still
#' raises a warning or an error (which `targets` records), whatever the level.
#'
#' @return The current level, as a string.
#' @export
#' @examples
#' pipeline_log_level()
#' old <- options(uec.daily.sitrep.log_level = "debug")
#' pipeline_log_level()
#' options(old)
pipeline_log_level <- function() {
  opt <- getOption("uec.daily.sitrep.log_level")
  if (!is.null(opt)) {
    return(check_log_level(opt, "option {.code uec.daily.sitrep.log_level}"))
  }
  env <- Sys.getenv("UEC_LOG_LEVEL")
  if (nzchar(env)) {
    return(check_log_level(env, "environment variable {.envvar UEC_LOG_LEVEL}"))
  }
  "info"
}

log_levels <- function() {
  c(debug = 1L, info = 2L, success = 3L, warn = 4L, error = 5L, off = 6L)
}

# Returns `level` in canonical form, or aborts. `what` names where it came from (cli markup).
check_log_level <- function(level, what = "{.var log_level}") {
  valid <- names(log_levels())
  canonical <- if (rlang::is_string(level)) tolower(trimws(level)) else NA_character_
  if (identical(canonical, "warning")) canonical <- "warn"
  if (!canonical %in% valid) {
    cli::cli_abort(c(
      paste(what, "must be one of {.or {.val {valid}}}."),
      "x" = "It is {.val {level}}."
    ))
  }
  canonical
}

# The logging functions. `...` is a cli-formatted message, interpolated in the caller's
# environment like cli::cli_text(). Each line is signalled as a message of class
# `uec_log_<level>` (and `uec_log`), so it can be caught or muffled.
log_debug <- function(..., .envir = parent.frame()) {
  log_message("debug", ..., .envir = .envir)
}

log_info <- function(..., .envir = parent.frame()) {
  log_message("info", ..., .envir = .envir)
}

log_success <- function(..., .envir = parent.frame()) {
  log_message("success", ..., .envir = .envir)
}

log_warn <- function(..., .envir = parent.frame()) {
  log_message("warn", ..., .envir = .envir)
}

log_error <- function(..., .envir = parent.frame()) {
  log_message("error", ..., .envir = .envir)
}

log_message <- function(level, ..., .envir = parent.frame()) {
  # Formatted before the level check, so a broken message fails in the tests (which run
  # with logging off) rather than only when someone turns on debug logging.
  text <- cli::format_inline(..., .envir = .envir)
  levels <- log_levels()
  if (levels[[level]] < levels[[pipeline_log_level()]]) {
    return(invisible(FALSE))
  }
  style <- switch(
    level,
    debug = list(symbol = cli::symbol$circle, colour = cli::col_grey),
    info = list(symbol = cli::symbol$info, colour = cli::col_cyan),
    success = list(symbol = cli::symbol$tick, colour = cli::col_green),
    warn = list(symbol = cli::symbol$warning, colour = cli::col_yellow),
    error = list(symbol = cli::symbol$cross, colour = cli::col_red)
  )
  prefix <- paste(
    style$symbol,
    format(Sys.time(), "%H:%M:%S"),
    formatC(toupper(level), width = -7L)
  )
  rlang::inform(
    paste(style$colour(prefix), text),
    class = c(paste0("uec_log_", level), "uec_log")
  )
  invisible(TRUE)
}

# Time since `start`, for log messages, e.g. "2.4s" or "3m 12s".
format_elapsed <- function(start, end = Sys.time()) {
  secs <- as.numeric(difftime(end, start, units = "secs"))
  if (secs < 60) {
    sprintf("%.1fs", secs)
  } else {
    sprintf("%dm %02ds", as.integer(secs %/% 60), as.integer(round(secs %% 60)))
  }
}

# File size for log messages, e.g. "2.4 Mb".
format_size <- function(bytes) {
  format(structure(as.numeric(bytes), class = "object_size"), units = "auto")
}

# Row and cell counts for log messages, e.g. "1,234,567".
format_n <- function(x) {
  format(x, big.mark = ",", scientific = FALSE, trim = TRUE)
}
