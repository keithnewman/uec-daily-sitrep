// The measures the dashboard shows, built from gold metric columns.
import type { DayRow } from "./places";

export type MeasureKey =
  | "occupancy" | "occ" | "open" | "flu" | "noro" | "rsv" | "ls21" | "esc" | "void";

export interface Measure {
  key: MeasureKey;
  /** Short label: Measure menu, chart headings, tooltips. */
  label: string;
  /** Caption under a headline figure. */
  tile: string;
  /** Completes "On <date>, <value> ..." in summaries. */
  noun: string;
  unit: "pct" | "count";
  get: (r: DayRow) => number | null;
  /** Extra detail beside a value, e.g. the counts behind a percentage. */
  detail?: (r: DayRow) => string | null;
}

/** Adds values, leaving missing ones out; missing only when all are (as gold does). */
export function add(...values: (number | null | undefined)[]): number | null {
  let sum: number | null = null;
  for (const v of values) if (v != null) sum = (sum ?? 0) + v;
  return sum;
}

const nf = new Intl.NumberFormat("en-GB");

export const MEASURES: Measure[] = [
  {
    key: "occupancy", label: "G&A bed occupancy", tile: "G&A bed occupancy", unit: "pct",
    noun: "of open general and acute beds were occupied",
    get: (r) =>
      r.ga_total_beds_open && r.ga_total_beds_occupied != null
        ? r.ga_total_beds_occupied / r.ga_total_beds_open
        : null,
    detail: (r) =>
      r.ga_total_beds_open && r.ga_total_beds_occupied != null
        ? `${nf.format(r.ga_total_beds_occupied)} of ${nf.format(r.ga_total_beds_open)} beds`
        : null,
  },
  {
    key: "occ", label: "G&A beds occupied", tile: "G&A beds occupied", unit: "count",
    noun: "general and acute beds were occupied", get: (r) => r.ga_total_beds_occupied ?? null,
  },
  {
    key: "open", label: "G&A beds open", tile: "G&A beds open", unit: "count",
    noun: "general and acute beds were open", get: (r) => r.ga_total_beds_open ?? null,
  },
  {
    key: "flu", label: "Beds occupied by lab-confirmed flu", tile: "beds occupied by lab-confirmed flu",
    unit: "count",
    noun: "general and acute or critical care beds were occupied by laboratory-confirmed cases of influenza",
    get: (r) => add(r.flu_ga_beds_occupied, r.flu_cc_beds_occupied),
  },
  {
    key: "noro", label: "Beds closed: D&V or norovirus", tile: "beds closed: D&V or norovirus",
    unit: "count", noun: "beds were closed because of diarrhoea and vomiting or norovirus",
    get: (r) => add(r.noro_adult_beds_closed, r.noro_paed_beds_closed),
  },
  {
    key: "rsv", label: "Paediatric beds closed: RSV", tile: "children's beds closed: RSV",
    unit: "count", noun: "paediatric beds were closed because of respiratory syncytial virus (RSV)",
    get: (r) => r.rsv_paed_beds_closed ?? null,
  },
  {
    key: "ls21", label: "Patients in hospital 21+ days", tile: "patients in hospital 21+ days",
    unit: "count", noun: "beds were occupied by patients with a length of stay of 21 days or more",
    get: (r) => r.long_stay_21_days ?? null,
  },
  {
    key: "esc", label: "Escalation beds open", tile: "escalation beds open", unit: "count",
    noun: "escalation beds were open", get: (r) => r.ga_total_escalation_beds_open ?? null,
  },
  {
    key: "void", label: "G&A void beds", tile: "void beds", unit: "count",
    noun: "general and acute beds were void (unavailable to non-COVID admissions)",
    get: (r) => r.ga_total_beds_void ?? null,
  },
];

export const MEASURE: Record<MeasureKey, Measure> = Object.fromEntries(
  MEASURES.map((m) => [m.key, m]),
) as Record<MeasureKey, Measure>;

export const isMeasureKey = (k: string | null): k is MeasureKey => k != null && k in MEASURE;

/** Headline figures on the Overview, in order. */
export const HEADLINE: MeasureKey[] = ["occupancy", "flu", "noro", "esc"];
/** Small multiples under the main chart (the selected measure is left out). */
export const SMALL_MULTIPLES: MeasureKey[] = ["flu", "noro", "rsv", "ls21"];

// Definitions for the (i) toggletips and the About page. "footnotes" means the
// workbook footnotes and the data dictionary (metric_lookup.csv) define it;
// "none" means the workbooks don't, so the wording needs checking.
// TODO: move these into the data dictionary (ROADMAP module 6, "Wording").
export interface Definition {
  text: string;
  source: "footnotes" | "none";
}

export const DEFINITIONS: Record<MeasureKey, Definition> = {
  occupancy: { source: "footnotes", text: 'Occupied G&A beds as a share of G&A beds open. The workbooks call open beds "available". Void beds are reported separately and are not part of the calculation. 2021-22 has no total G&A figures, so its totals add up adult and paediatric beds.' },
  occ: { source: "footnotes", text: "G&A beds occupied, as reported for each day. 2021-22 adds up adult and paediatric beds." },
  open: { source: "footnotes", text: 'G&A beds open on the day. The workbooks call these "available". 2021-22 adds up adult and paediatric beds.' },
  flu: { source: "footnotes", text: "G&A beds plus critical care beds occupied by patients with laboratory-confirmed influenza." },
  noro: { source: "footnotes", text: "Adult and paediatric beds closed due to diarrhoea and vomiting or norovirus-like symptoms. This counts closed beds whether or not they are occupied; the number unoccupied is published separately." },
  rsv: { source: "footnotes", text: "Paediatric beds closed due to RSV. The number of those closed beds that are unoccupied is published separately." },
  ls21: { source: "footnotes", text: "Beds occupied by patients with a length of stay of 21 days or more. The workbooks also give 7 and 14 days or more." },
  esc: { source: "none", text: "G&A beds open on top of a trust's core bed base, usually opened for a short time to meet demand. Published from 2023-24 onwards, alongside core beds." },
  void: { source: "none", text: "G&A beds unavailable to non-COVID admissions, as the workbooks label them. Not published in 2021-22." },
};

export const SOURCE_TEXT: Record<Definition["source"], string> = {
  footnotes: "Source: workbook footnotes and the data dictionary.",
  none: "The workbooks don't define this. Wording to be checked against NHS England's guidance.",
};

/** Abbreviations marked up with <abbr>, with sentence-case titles. */
export const ABBREVIATIONS: Record<string, string> = {
  "G&A": "General and acute",
  "D&V": "Diarrhoea and vomiting",
  RSV: "Respiratory syncytial virus",
};

/** Seasons whose total G&A figures the gold layer derives (see derive_ga_totals()). */
export const DERIVED_TOTAL_SEASONS = ["2021-22"];
