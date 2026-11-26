import { Abbr } from "../components/Abbr";
import { SOURCE_URL } from "../components/Shell";
import type { Manifest } from "../data/load";
import { DEFINITIONS, MEASURES, SOURCE_TEXT } from "../data/measures";
import { parseDate } from "../data/places";
import { dMed } from "../lib/format";

/** A placeholder for a view that module 7 builds. */
export function Stub({ title, items }: { title: string; items: string[] }) {
  return (
    <>
      <div className="view-head">
        <h2>{title}</h2>
        <p>Coming in a later release. This view will have its own filter bar under the navigation.</p>
      </div>
      <div className="stub">
        <strong>What this view will show</strong>
        <ul>
          {items.map((i) => (
            <li key={i}>
              <Abbr text={i} />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

export function About({ manifest }: { manifest: Manifest }) {
  return (
    <>
      <div className="view-head">
        <h2>About the data</h2>
      </div>
      <div className="prose">
        <p>
          <strong>This is an independent project. It is not produced, endorsed or checked by NHS England.</strong> It reuses
          the NHS England Urgent and Emergency Care Daily Situation Reports, which are published weekly each winter.
        </p>
        <h3>Source and licence</h3>
        <p>
          Contains public sector information licensed under the Open Government Licence v3.0. NHS England's statistics pages
          are at{" "}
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
        <h3>Definitions</h3>
        <p>These paraphrase the definitions in the workbook footnotes.</p>
        <dl className="defs">
          {MEASURES.map((m) => (
            <div key={m.key}>
              <dt>
                <Abbr text={m.label} />
              </dt>
              <dd>
                <Abbr text={DEFINITIONS[m.key].text} /> <span className="src">{SOURCE_TEXT[DEFINITIONS[m.key].source]}</span>
              </dd>
            </div>
          ))}
        </dl>
        <h3>How the figures are built</h3>
        <p>
          A scheduled open-source pipeline downloads each season's workbook, reshapes it and validates it. Region figures add
          up the trusts in each region. England figures are taken from the workbook as published. 2021-22 has no total
          general and acute figures, so its totals add up adult and paediatric beds. Trust mergers are noted on the trusts
          they affect.
        </p>
        <p>
          Some checks only warn, such as a trust reporting more occupied beds than open beds. The figures are left as
          published, and a warning appears on any page that is showing one of them.
        </p>
        <h3>Accessibility</h3>
        <p>
          This site aims to meet WCAG 2.2 AA. Every chart has a written summary and a table. It has light and dark themes,
          and follows your device setting unless you choose one. Any known gaps will be listed here.
        </p>
      </div>
    </>
  );
}
