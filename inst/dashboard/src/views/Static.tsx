import { useEffect } from "react";
import { Abbr } from "../components/Abbr";
import { SourceNote } from "../components/SourceNote";
import { REPO_URL, SOURCE_URL } from "../components/Shell";
import { loadParquet, useAsync, type Manifest } from "../data/load";
import { DEFINITIONS, MEASURES } from "../data/measures";
import { parseDate } from "../data/places";
import { viewHref } from "../state/url";
import type { FootnotesRow, ValidationIssuesRow, ValidationRow } from "../data/schema.gen";
import { dMed, nf } from "../lib/format";

const OGL_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/";
const FLU_TRACKER_URL = "https://nhsml-nuct.shinyapps.io/NationalFlu/";
const FLU_TRACKER_SOURCE_URL = "https://github.com/MLCSU/NationalFlu";

const plural = (n: number, one: string, many = `${one}s`) => `${nf.format(n)} ${n === 1 ? one : many}`;

/** Every season's workbook footnotes, newest season first, each behind a disclosure. */
function Footnotes({ manifest }: { manifest: Manifest }) {
  const paths = manifest.seasons.map((s) => s.files.footnotes?.path).filter((p): p is string => !!p);
  const notes = useAsync(async () => (await Promise.all(paths.map((p) => loadParquet<FootnotesRow>(p)))).flat(), paths.join("|"));
  if (notes.error) return <p className="note">The footnotes couldn't be loaded: {notes.error.message}</p>;
  if (!notes.data) return <p aria-busy="true">Loading footnotes…</p>;
  const all = notes.data;
  return (
    <>
      {[...manifest.seasons].reverse().map((s) => {
        const these = all.filter((f) => f.season === s.season).sort((a, b) => Number(a.footnote_id) - Number(b.footnote_id));
        if (!these.length) return <p key={s.season}>{s.season}: no footnotes.</p>;
        return (
          <details key={s.season} className="footnotes">
            <summary>
              {s.season}: {plural(these.length, "footnote")}
            </summary>
            <ul>
              {these.map((f) => (
                <li key={f.footnote_id}>
                  <Abbr text={f.text ?? ""} /> {f.sheets && <span className="src">Sheets: <Abbr text={f.sheets} />.</span>}
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </>
  );
}

/** The latest pipeline run's checks, and the figures that failed a soft check. */
function Validation({ manifest, issues }: { manifest: Manifest; issues: ValidationIssuesRow[] | null }) {
  const path = manifest.tables.validation?.path;
  const checks = useAsync(() => (path ? loadParquet<ValidationRow>(path) : Promise.resolve([])), path ?? "none");
  if (checks.error) return <p className="note">The validation results couldn't be loaded: {checks.error.message}</p>;
  if (!checks.data) return <p aria-busy="true">Loading validation results…</p>;
  const rows = checks.data;
  const failed = rows.filter((r) => !r.passed);
  const stages = [...new Set(rows.map((r) => r.stage ?? ""))].filter(Boolean);
  return (
    <>
      {rows.length ? (
        <p>
          The latest run made {plural(rows.length, "check")} on the {stages.join(" and ")} tables, and{" "}
          {failed.length ? `${plural(rows.length - failed.length, "check")} passed.` : "every check passed."} A failed
          &ldquo;stop&rdquo; check stops the pipeline, so the published figures have passed all of those.
        </p>
      ) : (
        <p>No validation results were published with this build.</p>
      )}
      {failed.length > 0 && (
        <ul>
          {failed.map((r, i) => (
            <li key={i}>
              {r.stage} {r.table}: {r.check}. {plural(Number(r.n_failed ?? 0), "row")} of {nf.format(Number(r.n ?? 0))} failed
              {r.severity === "warn" ? " (a warning: the figures are left as published)." : "."}
            </li>
          ))}
        </ul>
      )}
      {issues && (
        <p>
          {issues.length
            ? `${plural(issues.length, "figure")} in the published data ${issues.length === 1 ? "fails" : "fail"} a soft check. Any page showing one has a data-quality warning.`
            : "No published figure fails a soft check."}
        </p>
      )}
    </>
  );
}

/** The About page's sections, in page order: the heading's id and its text. */
const SECTIONS = {
  source: "Source and licence",
  footnotes: "Footnotes",
  definitions: "Definitions",
  method: "How the figures are built",
  comparisons: "Comparing with earlier seasons",
  validation: "Validation",
  accessibility: "Accessibility",
  acknowledgements: "Acknowledgements",
} as const;

function SectionHeading({ id }: { id: keyof typeof SECTIONS }) {
  return <h3 id={id}>{SECTIONS[id]}</h3>;
}

/** Links to each section. Beside the text on wide screens, where it stays in view; above it on narrow ones. */
function Contents() {
  return (
    <nav className="toc" aria-labelledby="toc-title">
      <p id="toc-title">On this page</p>
      <ul>
        {Object.entries(SECTIONS).map(([id, title]) => (
          <li key={id}>
            <a href={`#${id}`}>{title}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function About({ manifest, issues }: { manifest: Manifest; issues: ValidationIssuesRow[] | null }) {
  // A link such as about/#validation: the browser looks for the heading before
  // React has drawn it, so scroll to it once the page is there. (An effect with an
  // empty list of dependencies runs once, after the first render.)
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView?.({ behavior: "instant" });
  }, []);

  return (
    <>
      <div className="view-head">
        <h2>About the data</h2>
      </div>
      <div className="about-layout">
        <Contents />
        <div className="prose">
          <p>
            <strong>This is an independent project. It is not produced, endorsed or checked by NHS England.</strong> It reuses
            the NHS England Urgent and Emergency Care Daily Situation Reports, which are published weekly each winter.
          </p>
          <SectionHeading id="source" />
          <p>
            Contains public sector information licensed under the{" "}
            <a href={OGL_URL}>Open Government Licence v3.0</a>. The data is published by NHS England. NHS England's statistics
            pages are at{" "}
            <a href={SOURCE_URL} target="_blank" rel="noopener">
              england.nhs.uk/statistics/statistical-work-areas/uec-sitrep<span className="new-tab"> (opens in new tab)</span>
            </a>
            .
          </p>
          <ul>
            {[...manifest.seasons].reverse().map((s) => (
              <li key={s.season}>
                {s.season}: {dMed.format(parseDate(s.period_start))} to {dMed.format(parseDate(s.period_end))},{" "}
                <a href={s.source_url}>workbook</a> published {dMed.format(parseDate(s.published))}
              </li>
            ))}
          </ul>
          <p>
            These pages were last built on {dMed.format(new Date(manifest.built_at))}, with pipeline version{" "}
            {manifest.pipeline_version}.
          </p>
          <SectionHeading id="footnotes" />
          <p>
            Each workbook's footnotes, as published. They define the measures and note trust mergers and data problems.
          </p>
          <Footnotes manifest={manifest} />
          <SectionHeading id="definitions" />
          <p>
            These paraphrase the workbook footnotes. Where the workbooks don't define a measure, they paraphrase NHS England's
            guidance instead, and link to it.
          </p>
          <dl className="defs">
            {MEASURES.map((m) => (
              <div key={m.key}>
                <dt>
                  <Abbr text={m.label} />
                </dt>
                <dd>
                  <Abbr text={DEFINITIONS[m.key].text} /> <SourceNote def={DEFINITIONS[m.key]} />
                </dd>
              </div>
            ))}
          </dl>
          <SectionHeading id="method" />
          <p>
            A scheduled open-source pipeline downloads each season's workbook, reshapes it and validates it. Region figures add
            up the trusts in each region. England figures are taken from the workbook as published. 2021-22 has no total
            general and acute figures, so its totals add up adult and paediatric beds. Trust mergers are noted on the trusts
            they affect.
          </p>
          <p>
            Some checks only warn, such as a trust reporting more occupied beds than open beds. The figures are left as
            published, and a warning appears on any page that is showing one of them. Other warnings, such as a trust&apos;s
            figure that jumps up or down for a single day while the days either side agree, are only listed in the
            validation results below.
          </p>
          <p>
            The files behind every page, and what each of their columns holds, are listed on the{" "}
            <a href={viewHref("dictionary")}>Data files and dictionary</a> page.
          </p>
          <SectionHeading id="comparisons" />
          <p>
            Daily figures have a weekly pattern: for example, fewer patients tend to be discharged at weekends. Comparing a
            Sunday with a Saturday a year earlier would mix that pattern into the change. So every year-earlier figure and
            sentence on this site uses the same day of the week, the one nearest the same date. That is 364 days earlier, so
            1 or 2 days later in the calendar: Thursday 31 December 2026 is compared with Thursday 1 January 2026. Further
            back, the day stays within 3 days of the same date.
          </p>
          <p>
            The Overview also gives its dates&apos; ISO weeks. ISO weeks run Monday to Sunday, as in UKHSA&apos;s surveillance
            reports, and week 1 is the week with the year&apos;s first Thursday. Week numbers are for reference only, and
            aren&apos;t used to match days: some years have 53 weeks, so the same day of the week a year earlier can be in a
            week with another number. In the example above, 31 December 2026 is in week 53 and 1 January 2026 in week 1.
          </p>
          <p>
            Charts line previous seasons up by day of the week in the same way, so that a Monday sits above a Monday. You
            can line them up by calendar date instead in Settings. Hover text and tables always give each point&apos;s real
            date.
          </p>
          <SectionHeading id="validation" />
          <Validation manifest={manifest} issues={issues} />
          <SectionHeading id="accessibility" />
          <p>
            This site aims to meet WCAG 2.2 AA. Every chart has a written summary, a table and a CSV download, and can be read
            with the keyboard. Series are told apart by line style and labels as well as colour. It has light and dark themes,
            and follows your device setting unless you choose one. The layout works at 320 pixels wide and with text enlarged
            to 200%.
          </p>
          <p>Known gaps:</p>
          <ul>
            <li>
              On the Beds view in the light theme, the orange used for patients in hospital 21 days or more, and for void
              beds, has a contrast of 2.5:1 against the page, below the 3:1 WCAG asks for. Each orange
              line or bar has a text label beside it, and its figures are in the chart&apos;s table.
            </li>
            <li>
              On the Regions and trusts view in the light theme, four of the eight colours on the chart comparing areas
              are below 3:1 against the page. Every line is labelled with its area, and the figures are in the table.
            </li>
            <li>
              Every change to the site is checked automatically with axe-core, including text contrast in Chromium, in
              both themes. Chart lines and symbols, which axe can&apos;t measure, were checked by hand in Firefox only.
              Their colours are set by the site, so other browsers should match, but this hasn&apos;t been tested.
            </li>
            <li>
              The site has been tested with the keyboard and with automated tools, but not yet with a screen reader
              (NVDA, VoiceOver).
            </li>
            <li>
              Definitions the workbooks don't give come from NHS England's guidance on the daily situation report web form,
              last updated on 5 August 2024. A later version may exist, and I haven't checked for one. Each definition says
              where its wording comes from.
            </li>
          </ul>
          <p>
            To report a problem, open an issue on the project's{" "}
            <a href={`${REPO_URL}/issues`}>GitHub repository</a>.
          </p>
          <SectionHeading id="acknowledgements" />
          <p>
            My thanks to Andy McCann and the DS Team within NUCT at NHS ML who created the original inspiration for this app
            with their <a href={FLU_TRACKER_URL}>&lsquo;flu-tracker&rsquo; Shiny application</a> (
            <a href={FLU_TRACKER_SOURCE_URL}>source code</a>).
          </p>
        </div>
      </div>
    </>
  );
}
