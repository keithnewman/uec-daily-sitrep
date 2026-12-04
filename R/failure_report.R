#' Explain why a pipeline run failed
#'
#' @description
#' `pipeline_failure_report()` reads the errors recorded in a `targets` store
#' after a failed [run_pipeline()], and writes a short Markdown summary: which
#' stage failed, what that most likely means, and each error message. The
#' scheduled workflow puts it in the GitHub issue it opens when a run fails.
#'
#' The stage is worked out from the target that failed:
#'
#' * **acquisition** (finding, planning or downloading the workbooks): NHS
#'   England may have moved or renamed the files, or its website may have been
#'   unavailable;
#' * **reading** (the bronze and silver targets): NHS England has probably
#'   changed the workbook layout, so a sheet, header or label isn't where the
#'   parser expects it;
#' * **validation**: a hard check failed on the silver or gold tables;
#' * **gold** (building, writing or publishing the gold files).
#'
#' @param store The `targets` data store of the failed run.
#' @param file Path of a Markdown file to write, or `NULL` for none.
#' @return The summary, as a single string (invisibly when `file` is given).
#' @seealso [run_pipeline()]
#' @export
#' @examples
#' cat(pipeline_failure_report(tempfile()))
pipeline_failure_report <- function(store = "_targets", file = NULL) {
  errors <- pipeline_errors(store)
  text <- if (is.null(errors)) {
    paste(
      "The pipeline left no record of its targets, so it probably stopped before it started",
      "(for example while installing packages). See the job log."
    )
  } else if (nrow(errors) == 0L) {
    "No target recorded an error. See the job log."
  } else {
    stages <- failure_stages()
    errors$stage <- stages$stage[match(errors$target, stages$target)]
    errors$stage[is.na(errors$stage)] <- "gold"
    found <- intersect(names(stage_explanations()), errors$stage)
    explain <- stage_explanations()[found]
    shown <- utils::head(errors, 20L)
    message <- gsub("\\s+", " ", trimws(cli::ansi_strip(shown$error)))
    message <- ifelse(nchar(message) > 500L, paste0(substr(message, 1L, 497L), "..."), message)
    c(
      paste(explain, collapse = "\n\n"),
      "",
      "Errors:",
      "",
      paste0("- `", shown$name, "` (", shown$stage, "): ", message),
      if (nrow(errors) > nrow(shown)) paste0("- and ", nrow(errors) - nrow(shown), " more.")
    ) |>
      paste(collapse = "\n")
  }
  if (is.null(file)) {
    return(text)
  }
  dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
  writeLines(text, file)
  invisible(text)
}

# The errored targets in `store`: `name` (the branch, if it is one), `target` (its parent
# target) and `error`. NULL when there is no store to read.
pipeline_errors <- function(store) {
  if (!dir.exists(store)) {
    return(NULL)
  }
  meta <- tryCatch(
    targets::tar_meta(fields = c("parent", "error"), store = store),
    error = \(e) NULL
  )
  if (is.null(meta)) {
    return(NULL)
  }
  meta <- meta[!is.na(meta$error) & nzchar(meta$error), ]
  dplyr::tibble(
    name = meta$name,
    target = dplyr::coalesce(meta$parent, meta$name),
    error = meta$error
  )
}

# The stage of each target in inst/_targets.R. Targets not listed count as "gold".
failure_stages <- function() {
  stage <- list(
    acquisition = c(
      "years", "season_plan", "restored_files", "build_years", "build_urls",
      "available_years", "sitrep_url", "sitrep_file"
    ),
    reading = c(
      "bronze", "bronze_cells", "bronze_footnotes", "silver_branch", "silver_trust",
      "silver_england", "silver_periods", "trusts", "silver_footnotes"
    ),
    validation = c(
      "silver_interrogation", "silver_validation", "gold_interrogation", "gold_validation"
    )
  )
  dplyr::tibble(
    target = unlist(stage, use.names = FALSE),
    stage = rep(names(stage), lengths(stage))
  )
}

stage_explanations <- function() {
  c(
    acquisition = paste(
      "Finding or downloading a workbook failed. NHS England may have moved or renamed the",
      "files, or its website may have been unavailable; if so, a later run may succeed."
    ),
    reading = paste(
      "Reading a workbook failed. NHS England has probably changed the workbook layout: a",
      "sheet, header or label isn't where the parser expects it. Compare the new workbook",
      "with the layout described in ROADMAP.md."
    ),
    validation = paste(
      "A hard validation check failed. The validation-reports artifact of the run has the",
      "details."
    ),
    gold = "Building, checking or writing the gold files failed."
  )
}
