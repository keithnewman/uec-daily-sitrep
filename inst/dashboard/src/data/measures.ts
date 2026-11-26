// The measures the dashboard shows, built from gold metric columns.
import type { DayRow } from "./places";
import type { MetricName } from "./schema.gen";

export type MeasureKey =
  | "occupancy" | "occ" | "open" | "flu" | "noro" | "rsv" | "ls21" | "esc" | "void"
  | "ls7" | "ls14" | "rsvfree" | "closures" | "diverts";

export interface Measure {
  key: MeasureKey;
  /** Short label: Measure menu, chart headings, tooltips. */
  label: string;
  /** Caption under a headline figure. */
  tile: string;
  /** Completes "On <date>, <value> ..." in summaries. */
  noun: string;
  unit: "pct" | "count";
  /** The gold columns it is built from, to match data-quality warnings. */
  metrics: MetricName[];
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
    key: "occupancy", label: "G&A bed occupancy", tile: "G&A bed occupancy", unit: "pct", metrics: ["ga_total_beds_open", "ga_total_beds_occupied"],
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
    key: "occ", label: "G&A beds occupied", tile: "G&A beds occupied", unit: "count", metrics: ["ga_total_beds_occupied"],
    noun: "general and acute beds were occupied", get: (r) => r.ga_total_beds_occupied ?? null,
  },
  {
    key: "open", label: "G&A beds open", tile: "G&A beds open", unit: "count", metrics: ["ga_total_beds_open"],
    noun: "general and acute beds were open", get: (r) => r.ga_total_beds_open ?? null,
  },
  {
    key: "flu", label: "Beds occupied by lab-confirmed flu", tile: "beds occupied by lab-confirmed flu",
    unit: "count", metrics: ["flu_ga_beds_occupied", "flu_cc_beds_occupied"],
    noun: "general and acute or critical care beds were occupied by laboratory-confirmed cases of influenza",
    get: (r) => add(r.flu_ga_beds_occupied, r.flu_cc_beds_occupied),
  },
  {
    key: "noro", label: "Beds closed: D&V or norovirus", tile: "beds closed: D&V or norovirus",
    unit: "count", metrics: ["noro_adult_beds_closed", "noro_paed_beds_closed"], noun: "beds were closed because of diarrhoea and vomiting or norovirus",
    get: (r) => add(r.noro_adult_beds_closed, r.noro_paed_beds_closed),
  },
  {
    key: "rsv", label: "Paediatric beds closed: RSV", tile: "children's beds closed: RSV",
    unit: "count", metrics: ["rsv_paed_beds_closed"], noun: "paediatric beds were closed because of respiratory syncytial virus (RSV)",
    get: (r) => r.rsv_paed_beds_closed ?? null,
  },
  {
    key: "ls21", label: "Patients in hospital 21+ days", tile: "patients in hospital 21+ days",
    unit: "count", metrics: ["long_stay_21_days"], noun: "beds were occupied by patients with a length of stay of 21 days or more",
    get: (r) => r.long_stay_21_days ?? null,
  },
  {
    key: "esc", label: "Escalation beds open", tile: "escalation beds open", unit: "count", metrics: ["ga_total_escalation_beds_open"],
    noun: "escalation beds were open", get: (r) => r.ga_total_escalation_beds_open ?? null,
  },
  {
    key: "void", label: "G&A void beds", tile: "void beds", unit: "count", metrics: ["ga_total_beds_void"],
    noun: "general and acute beds were void (unavailable to non-COVID admissions)",
    get: (r) => r.ga_total_beds_void ?? null,
  },
  {
    key: "ls7", label: "Patients in hospital 7+ days", tile: "patients in hospital 7+ days",
    unit: "count", metrics: ["long_stay_7_days"],
    noun: "beds were occupied by patients with a length of stay of 7 days or more",
    get: (r) => r.long_stay_7_days ?? null,
  },
  {
    key: "ls14", label: "Patients in hospital 14+ days", tile: "patients in hospital 14+ days",
    unit: "count", metrics: ["long_stay_14_days"],
    noun: "beds were occupied by patients with a length of stay of 14 days or more",
    get: (r) => r.long_stay_14_days ?? null,
  },
  {
    key: "rsvfree", label: "Unoccupied paediatric beds closed: RSV", tile: "unoccupied children's beds closed: RSV",
    unit: "count", metrics: ["rsv_paed_beds_closed_unoccupied"],
    noun: "of the paediatric beds closed because of respiratory syncytial virus (RSV) were unoccupied",
    get: (r) => r.rsv_paed_beds_closed_unoccupied ?? null,
  },
  {
    key: "closures", label: "A&E closures", tile: "A&E closures", unit: "count", metrics: ["ae_closures"],
    noun: "A&E closures were reported", get: (r) => r.ae_closures ?? null,
  },
  {
    key: "diverts", label: "A&E diverts", tile: "A&E diverts", unit: "count", metrics: ["ae_diverts"],
    noun: "A&E diverts were reported", get: (r) => r.ae_diverts ?? null,
  },
];

/** The Overview's Measure menu; the other measures have their own views. */
export const OVERVIEW_MENU: MeasureKey[] = [
  "occupancy", "occ", "open", "flu", "noro", "rsv", "ls21", "esc", "void",
];

export const MEASURE: Record<MeasureKey, Measure> = Object.fromEntries(
  MEASURES.map((m) => [m.key, m]),
) as Record<MeasureKey, Measure>;

export const isOverviewMeasure = (k: string | null): k is MeasureKey =>
  k != null && (OVERVIEW_MENU as string[]).includes(k);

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
  ls21: { source: "footnotes", text: "Beds occupied by patients with a length of stay of 21 days or more. The Beds page also shows 7 and 14 days or more." },
  esc: { source: "none", text: "G&A beds open on top of a trust's core bed base, usually opened for a short time to meet demand. Published from 2023-24 onwards, alongside core beds." },
  void: { source: "none", text: "G&A beds unavailable to non-COVID admissions, as the workbooks label them. Not published in 2021-22." },
  ls7: { source: "footnotes", text: "Beds occupied by patients with a length of stay of 7 days or more. This includes those staying 14 and 21 days or more." },
  ls14: { source: "footnotes", text: "Beds occupied by patients with a length of stay of 14 days or more. This includes those staying 21 days or more." },
  rsvfree: { source: "footnotes", text: "Of the paediatric beds closed due to RSV, the number that are unoccupied." },
  closures: { source: "none", text: "A&E closures reported by each trust for the previous 24 hours." },
  diverts: { source: "none", text: "A&E diverts (ambulances sent to another A&E department) reported by each trust for the previous 24 hours." },
};

export const SOURCE_TEXT: Record<Definition["source"], string> = {
  footnotes: "Source: workbook footnotes and the data dictionary.",
  none: "The workbooks don't define this. Wording to be checked against NHS England's guidance.",
};

/** Abbreviations marked up with <abbr>, with sentence-case titles. */
export const ABBREVIATIONS: Record<string, string> = {
  "G&A": "General and acute",
  "D&V": "Diarrhoea and vomiting",
  "A&E": "Accident and emergency",
  RSV: "Respiratory syncytial virus",
};

/** Seasons whose total G&A figures the gold layer derives (see derive_ga_totals()). */
export const DERIVED_TOTAL_SEASONS = ["2021-22"];
