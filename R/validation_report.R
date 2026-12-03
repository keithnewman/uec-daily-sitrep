#' @rdname validate_silver
#' @export
write_validation_report <- function(validation, path) {
  check_validation_object(validation)
  if (!is.character(path) || length(path) != 1L || is.na(path)) {
    cli::cli_abort("{.var path} must be a single file path.")
  }
  dir.create(dirname(path), recursive = TRUE, showWarnings = FALSE)
  writeLines(validation_report_html(validation), path, useBytes = TRUE)
  log_info("Wrote the {validation$title} to {.file {path}}.")
  path
}

# The report is one self-contained HTML page with no scripts or external files, so it can
# be opened locally or uploaded as a CI artifact. Status is always given in words as well
# as colour.
validation_report_html <- function(validation) {
  report <- validation$report
  status <- overall_status(report)
  # Failed checks first (hard before soft), then the rest in the order they ran.
  report <- report[order(report$passed, report$severity != "stop"), ]
  created <- format(validation$created, "%d %B %Y %H:%M %Z")

  context <- paste0(
    "<dt>", html_escape(names(validation$context)), "</dt>",
    "<dd>", html_escape(validation$context), "</dd>",
    collapse = "\n"
  )

  result <- ifelse(
    is.na(report$n_failed), "Not evaluated", ifelse(report$passed, "Passed", "Failed")
  )
  result_class <- ifelse(report$passed, "pass", ifelse(report$severity == "stop", "fail", "warn"))
  rows <- paste0(
    "<tr class=\"", result_class, "\">",
    "<td>", html_escape(report$table), "</td>",
    "<td>", html_escape(report$check), "</td>",
    "<td>", html_escape(report$column), "</td>",
    "<td>", ifelse(report$severity == "stop", "Hard (stops)", "Soft (warns)"), "</td>",
    "<td class=\"num\">", format_count(report$n), "</td>",
    "<td class=\"num\">", format_count(report$n_failed), "</td>",
    "<td><strong>", result, "</strong></td>",
    "</tr>",
    collapse = "\n"
  )

  details <- purrr::map2_chr(validation$agents, validation$severity, \(agent, severity) {
    kind <- if (severity == "stop") "hard checks: failure stops the pipeline" else
      "soft checks: failure only warns"
    heading <- paste0(agent$label, " (", agent$tbl_name, "): ", kind)
    gt_report <- pointblank::get_agent_report(agent, title = ":none:")
    paste0(
      "<section aria-labelledby=\"agent-", agent$tbl_name, "\">\n",
      "<h3 id=\"agent-", agent$tbl_name, "\">", html_escape(heading), "</h3>\n",
      gt::as_raw_html(gt_report, inline_css = FALSE),
      "\n</section>"
    )
  })

  c(
    "<!DOCTYPE html>",
    "<html lang=\"en\">",
    "<head>",
    "<meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    paste0("<title>", html_escape(validation$title), "</title>"),
    "<style>", report_css(), "</style>",
    "</head>",
    "<body>",
    "<main>",
    paste0("<h1>", html_escape(validation$title), "</h1>"),
    paste0(
      "<p class=\"status ", status$class, "\" role=\"status\"><strong>Result: ",
      status$text, "</strong></p>"
    ),
    paste0("<p>Generated ", html_escape(created), ".</p>"),
    "<dl>", context, "</dl>",
    "<p>Hard checks stop the pipeline if they fail. Soft checks only warn; their failures are",
    "listed here for review. Each table's details below include CSV extracts of failing rows",
    "(up to 5,000 per check).</p>",
    "<h2>Summary</h2>",
    "<div class=\"scroll\">",
    "<table class=\"summary\">",
    paste(
      "<caption>Every check, failed checks first, with the number of rows checked and",
      "failed</caption>"
    ),
    "<thead><tr>",
    paste0(
      "<th scope=\"col\">", c("Table", "Check", "Columns", "Severity", "Rows checked",
                              "Rows failed", "Result"), "</th>",
      collapse = ""
    ),
    "</tr></thead>",
    "<tbody>", rows, "</tbody>",
    "</table>",
    "</div>",
    "<h2>Details by table</h2>",
    details,
    "</main>",
    "</body>",
    "</html>"
  )
}

overall_status <- function(report) {
  failed <- report[!report$passed, ]
  if (any(failed$severity == "stop")) {
    list(text = "Failed: hard checks failed, so the pipeline stops here", class = "fail")
  } else if (nrow(failed) > 0L) {
    list(text = "Passed with warnings: review the failed soft checks", class = "warn")
  } else {
    list(text = "Passed: every check passed", class = "pass")
  }
}

format_count <- function(x) {
  ifelse(is.na(x), "&ndash;", format(x, big.mark = ",", scientific = FALSE, trim = TRUE))
}

html_escape <- function(x) {
  x <- gsub("&", "&amp;", x, fixed = TRUE)
  x <- gsub("<", "&lt;", x, fixed = TRUE)
  x <- gsub(">", "&gt;", x, fixed = TRUE)
  gsub("\"", "&quot;", x, fixed = TRUE)
}

report_css <- function() {
  "
  body { font-family: system-ui, sans-serif; line-height: 1.5; color: #1a1a1a;
         background: #fff; margin: 0; }
  main { max-width: 75rem; margin: 0 auto; padding: 1rem; }
  h1, h2, h3 { line-height: 1.25; }
  h3 { margin-top: 2.5rem; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; }
  dt { font-weight: 600; }
  dd { margin: 0; }
  .status { padding: 0.75rem 1rem; border-left: 0.4rem solid; }
  .status.pass { background: #e8f5e9; border-color: #1b5e20; }
  .status.warn { background: #fff8e1; border-color: #8a5a00; }
  .status.fail { background: #fdecea; border-color: #b71c1c; }
  .scroll { overflow-x: auto; }
  table.summary { border-collapse: collapse; width: 100%; }
  table.summary caption { text-align: left; font-weight: 600; padding-bottom: 0.5rem; }
  table.summary th, table.summary td { border: 1px solid #c4c4c4; padding: 0.35rem 0.6rem;
                                       text-align: left; vertical-align: top; }
  table.summary thead th { background: #f2f2f2; }
  table.summary td.num { text-align: right; font-variant-numeric: tabular-nums; }
  table.summary tr.fail td { background: #fdecea; }
  table.summary tr.warn td { background: #fff8e1; }
  "
}

check_validation_object <- function(validation) {
  if (!inherits(validation, "uec_validation")) {
    cli::cli_abort(
      paste(
        "{.var validation} must be the object returned by {.fn interrogate_silver} or",
        "{.fn interrogate_gold}."
      )
    )
  }
  invisible(TRUE)
}
