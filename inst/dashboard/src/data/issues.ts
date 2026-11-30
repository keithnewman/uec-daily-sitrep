// Figures that failed a soft data-quality check (validation_issues.parquet), and
// whether a view is showing any of them.
import { DERIVED_TOTAL_SEASONS, type Measure } from "./measures";
import { isoDate, isRegion, isTrust, type Place } from "./places";
import { METRIC_DESCRIPTIONS, type MetricName, type TrustsRow, type ValidationIssuesRow } from "./schema.gen";
import { dMed, nf } from "../lib/format";

/** What a view is showing: a measure, over whole seasons and/or single days. */
export interface Shown {
  measure: Measure;
  seasons: string[];
  dates?: Date[];
}

export interface Warning {
  key: string;
  text: string;
  /** Labels of the measures on the page that use the figure. */
  affects: string[];
}

/** The gold columns a measure uses in a season, counting 2021-22's derived totals. */
function columnsUsed(m: Measure, season: string): string[] {
  if (!DERIVED_TOTAL_SEASONS.includes(season)) return m.metrics;
  return m.metrics.flatMap((c) =>
    c.startsWith("ga_total_beds_")
      ? [c, c.replace("ga_total", "ga_adult"), c.replace("ga_total", "ga_paed")]
      : [c],
  );
}

const BEDS: Record<string, string> = {
  ga_total_beds: "general and acute beds",
  ga_adult_beds: "adult general and acute beds",
  ga_paed_beds: "paediatric general and acute beds",
  cc_adult_beds: "adult critical care beds",
  picu_beds: "paediatric intensive care beds",
  nicu_cots: "neonatal intensive care cots",
};

function describe(i: ValidationIssuesRow, trusts: readonly TrustsRow[]): string {
  const metrics = (i.metrics ?? "").split("; ");
  const when = dMed.format(i.date as Date);
  const value = nf.format(i.value ?? 0);
  const limit = nf.format(i.limit ?? 0);
  if (i.check === "occupied_exceeds_open") {
    const trust = trusts.find((t) => t.trust_code === i.trust_code)?.trust_name ?? i.trust_code;
    const beds = BEDS[(metrics[0] ?? "").replace(/_open$/, "")] ?? "beds";
    return `${trust} (${i.trust_code}), ${when}: ${value} ${beds} were reported occupied, but only ${limit} open.`;
  }
  const what = METRIC_DESCRIPTIONS[metrics[0] as MetricName] ?? metrics[0];
  return `England, ${when}, ${what}: the trusts add up to ${value}, but the published England figure is ${limit}.`;
}

/**
 * The warnings for a place and what is shown about it. England includes every
 * trust's figures; a region, its trusts'; a trust, only its own.
 */
export function warningsFor(
  issues: readonly ValidationIssuesRow[],
  place: Place,
  shown: readonly Shown[],
  trusts: readonly TrustsRow[],
): Warning[] {
  const here = (i: ValidationIssuesRow) =>
    isTrust(place) ? i.trust_code === place : isRegion(place) ? i.region === place.slice(2) : true;
  const out: Warning[] = [];
  for (const i of issues.filter(here)) {
    const metrics = (i.metrics ?? "").split("; ");
    const day = isoDate(i.date as Date);
    const affects = shown
      .filter(
        (s) =>
          (s.seasons.includes(i.season ?? "") || s.dates?.some((d) => isoDate(d) === day)) &&
          columnsUsed(s.measure, i.season ?? "").some((c) => metrics.includes(c)),
      )
      .map((s) => s.measure.label);
    if (affects.length) {
      out.push({ key: `${i.check} ${day} ${i.trust_code} ${i.metrics}`, text: describe(i, trusts), affects: [...new Set(affects)] });
    }
  }
  return out;
}
