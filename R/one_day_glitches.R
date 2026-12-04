# One-day glitches: a trust's figure that jumps away from the figures either side of it for
# a single day, while those agree with each other and with the days around them. Two examples
# from 2021-22: R0D reports 0 patients staying 7 days or more on 19 February 2022, between 535
# and 504; RYJ reports 0 adult G&A beds open on 8 March 2022, between 995 and 994, which drops
# London's total by about 1,000 for that day.
#
# `trust` is long trust data with columns `year_end`, `date`, `trust_code`, `metric` and
# `value` (silver, or gold pivoted longer). Missing values are skipped, so "either side" means
# the nearest reported figures. Each series is one trust's metric in one season. A figure is a
# glitch when all of these hold:
#
# * it differs from the figures reported either side of it, in the same direction, by more
#   than `min_change` and by more than `rel_change` times that figure;
# * the median of the `window` figures reported on each side of it (at least
#   `2 * window - 2` of them) is at least `min_level`, so small, noisy counts are left alone;
# * it differs from that median by more than `min_change`, by more than `rel_change` times the
#   median, and by more than `spread` times the median absolute deviation of those figures, so
#   figures that swing from day to day (escalation beds, ward closures) are left alone.
#
# The defaults were set against every season from 2021-22 to 2026-27, to flag clear errors
# (a trust's 958 beds reported as 321 for a day) without flagging real day-to-day changes.
#
# Returns one row per reported value with columns `year_end`, `date`, `trust_code`, `metric`,
# `value`, `typical` (the median of the figures around it, or missing when it wasn't needed)
# and `glitch` (logical, never missing).
one_day_glitches <- function(trust, window = 3L, min_level = 20, rel_change = 0.5,
                             min_change = 10, spread = 5) {
  check_columns(trust, c("year_end", "date", "trust_code", "metric", "value"), "trust")
  x <- trust[!is.na(trust$value), c("year_end", "date", "trust_code", "metric", "value")]
  # Radix sorting is much faster than sorting by locale; only the grouping matters.
  x <- x[order(x$year_end, x$trust_code, x$metric, x$date, method = "radix"), ]
  # Rows are sorted by series, so a series' neighbours are the rows around it; `shift()`
  # blanks any that belong to another series.
  series <- dplyr::consecutive_id(x$year_end, x$trust_code, x$metric)
  value <- as.double(x$value)
  n <- length(value)
  shift <- function(i) {
    from <- seq_len(n) + i
    from[from < 1L | from > n] <- NA_integer_
    out <- value[from]
    out[series[from] != series | is.na(from)] <- NA_real_
    out
  }
  # The figures reported on each side, nearest first.
  near <- do.call(cbind, purrr::map(seq_len(window), \(i) cbind(shift(-i), shift(i))))

  margin <- \(ref) pmax(min_change, rel_change * ref)
  before <- near[, 1L]
  after <- near[, 2L]
  # Cheap test first: a step away from both neighbours, in the same direction.
  step <- !is.na(before) & !is.na(after) &
    abs(value - before) > margin(before) & abs(value - after) > margin(after) &
    sign(value - before) == sign(value - after)

  x$typical <- NA_real_
  x$glitch <- FALSE
  idx <- which(step)
  if (length(idx) > 0L) {
    around <- near[idx, , drop = FALSE]
    enough <- rowSums(!is.na(around)) >= 2L * window - 2L
    typical <- apply(around, 1L, stats::median, na.rm = TRUE)
    mad <- apply(around, 1L, stats::mad, na.rm = TRUE)
    away <- abs(value[idx] - typical)
    x$typical[idx] <- typical
    x$glitch[idx] <- enough & typical >= min_level &
      away > margin(typical) & away > spread * mad
  }
  x
}
