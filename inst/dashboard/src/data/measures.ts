// The measures the dashboard shows, built from gold metric columns.
import type { DayRow } from "./places";
import type { MetricName } from "./schema.gen";

/** The bed types on the Beds view. "ga" is all G&A beds, whose measures have the plain keys. */
export type BedType = "ga" | "adult" | "paed" | "cc" | "picu" | "nicu";
type BedStat = "occupancy" | "occ" | "open" | "void" | "spare";

export type MeasureKey =
  | "occupancy" | "occ" | "open" | "flu" | "noro" | "rsv" | "ls21" | "esc" | "void"
  | "ls7" | "ls14" | "rsvfree" | "closures" | "diverts"
  | "spare" | "core" | "adult_core" | "adult_esc"
  | `${Exclude<BedType, "ga">}_${BedStat}`
  | "fluga" | "flucc" | "noro_adult" | "noro_adult_free" | "noro_paed" | "noro_paed_free"
  | "covid" | "absences";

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

/** A gold column as a measure's value. */
const col = (c: MetricName) => (r: DayRow) => r[c] ?? null;

export interface BedTypeInfo {
  id: BedType;
  /** Bed type menu, and the start of chart headings ("Adult G&A beds open"). */
  label: string;
  /** Plain words for sentences: "adult general and acute beds". */
  words: string;
  /** "beds", or "cots" for neonatal care. */
  unit: "beds" | "cots";
  /** Gold column prefix, e.g. "ga_adult_beds_" for "ga_adult_beds_open". */
  prefix: string;
  /** Whether void beds are published (G&A only). */
  hasVoid: boolean;
  /** Whether core and escalation beds are published (total and adult G&A, from 2023-24). */
  hasCore: boolean;
}

export const BED_TYPES: BedTypeInfo[] = [
  { id: "ga", label: "G&A", words: "general and acute beds", unit: "beds", prefix: "ga_total_beds_", hasVoid: true, hasCore: true },
  { id: "adult", label: "Adult G&A", words: "adult general and acute beds", unit: "beds", prefix: "ga_adult_beds_", hasVoid: true, hasCore: true },
  { id: "paed", label: "Paediatric G&A", words: "paediatric general and acute beds", unit: "beds", prefix: "ga_paed_beds_", hasVoid: true, hasCore: false },
  { id: "cc", label: "Adult critical care", words: "adult critical care beds", unit: "beds", prefix: "cc_adult_beds_", hasVoid: false, hasCore: false },
  { id: "picu", label: "Paediatric intensive care", words: "paediatric intensive care beds", unit: "beds", prefix: "picu_beds_", hasVoid: false, hasCore: false },
  { id: "nicu", label: "Neonatal intensive care", words: "neonatal intensive care cots", unit: "cots", prefix: "nicu_cots_", hasVoid: false, hasCore: false },
];

export const isBedType = (v: string | null): v is BedType => BED_TYPES.some((b) => b.id === v);

/** A bed type's measure key: the plain key for all G&A beds, otherwise prefixed. */
export const bedKey = (b: BedType, stat: BedStat): MeasureKey => (b === "ga" ? stat : `${b}_${stat}`);

/** Occupied as a share of open, and the counts behind it. */
function occupancy(open: MetricName, occ: MetricName, unit: string): Pick<Measure, "get" | "detail"> {
  return {
    get: (r) => (r[open] && r[occ] != null ? (r[occ] as number) / (r[open] as number) : null),
    detail: (r) => (r[open] && r[occ] != null ? `${nf.format(r[occ] as number)} of ${nf.format(r[open] as number)} ${unit}` : null),
  };
}

/** Open minus occupied; missing when either is. */
const spare = (open: MetricName, occ: MetricName) => (r: DayRow) =>
  r[open] != null && r[occ] != null ? (r[open] as number) - (r[occ] as number) : null;

/** Occupancy, occupied, open, void and spare measures for the bed types other than all G&A. */
function bedTypeMeasures(b: BedTypeInfo): Measure[] {
  const open = `${b.prefix}open` as MetricName;
  const occ = `${b.prefix}occupied` as MetricName;
  const one = b.unit === "cots" ? "cot" : "bed";
  const out: Measure[] = [
    {
      key: bedKey(b.id, "occupancy"), label: `${b.label} ${one} occupancy`, tile: `${b.label} ${one} occupancy`, unit: "pct",
      metrics: [open, occ], noun: `of open ${b.words} were occupied`, ...occupancy(open, occ, b.unit),
    },
    {
      key: bedKey(b.id, "occ"), label: `${b.label} ${b.unit} occupied`, tile: `${b.label} ${b.unit} occupied`, unit: "count",
      metrics: [occ], noun: `${b.words} were occupied`, get: col(occ),
    },
    {
      key: bedKey(b.id, "open"), label: `${b.label} ${b.unit} open`, tile: `${b.label} ${b.unit} open`, unit: "count",
      metrics: [open], noun: `${b.words} were open`, get: col(open),
    },
    {
      key: bedKey(b.id, "spare"), label: `Spare ${b.label.replace(/^(Adult|Paediatric|Neonatal)/, (w) => w.toLowerCase())} ${b.unit}`,
      tile: `spare ${b.words}`, unit: "count", metrics: [open, occ],
      noun: `${b.words} were open but not occupied`, get: spare(open, occ),
    },
  ];
  if (b.hasVoid) {
    const v = `${b.prefix}void` as MetricName;
    out.push({
      key: bedKey(b.id, "void"), label: `${b.label} void beds`, tile: `${b.label} void beds`, unit: "count", metrics: [v],
      noun: `${b.words} were void (unavailable to non-COVID admissions)`, get: col(v),
    });
  }
  return out;
}

export const MEASURES: Measure[] = [
  {
    key: "occupancy", label: "G&A bed occupancy", tile: "G&A bed occupancy", unit: "pct", metrics: ["ga_total_beds_open", "ga_total_beds_occupied"],
    noun: "of open general and acute beds were occupied",
    ...occupancy("ga_total_beds_open", "ga_total_beds_occupied", "beds"),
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
    key: "spare", label: "Spare G&A beds", tile: "spare G&A beds", unit: "count", metrics: ["ga_total_beds_open", "ga_total_beds_occupied"],
    noun: "general and acute beds were open but not occupied", get: spare("ga_total_beds_open", "ga_total_beds_occupied"),
  },
  {
    key: "core", label: "G&A core beds open", tile: "G&A core beds open", unit: "count", metrics: ["ga_total_core_beds_open"],
    noun: "general and acute core beds were open", get: col("ga_total_core_beds_open"),
  },
  {
    key: "adult_core", label: "Adult G&A core beds open", tile: "adult G&A core beds open", unit: "count", metrics: ["ga_adult_core_beds_open"],
    noun: "adult general and acute core beds were open", get: col("ga_adult_core_beds_open"),
  },
  {
    key: "adult_esc", label: "Adult G&A escalation beds open", tile: "adult escalation beds open", unit: "count", metrics: ["ga_adult_escalation_beds_open"],
    noun: "adult general and acute escalation beds were open", get: col("ga_adult_escalation_beds_open"),
  },
  ...BED_TYPES.filter((b) => b.id !== "ga").flatMap(bedTypeMeasures),
  {
    key: "fluga", label: "G&A beds occupied: flu", tile: "G&A beds occupied: flu", unit: "count", metrics: ["flu_ga_beds_occupied"],
    noun: "general and acute beds were occupied by laboratory-confirmed cases of influenza", get: col("flu_ga_beds_occupied"),
  },
  {
    key: "flucc", label: "Critical care beds occupied: flu", tile: "critical care beds occupied: flu", unit: "count", metrics: ["flu_cc_beds_occupied"],
    noun: "critical care beds were occupied by laboratory-confirmed cases of influenza", get: col("flu_cc_beds_occupied"),
  },
  {
    key: "noro_adult", label: "Adult beds closed: D&V or norovirus", tile: "adult beds closed: D&V or norovirus", unit: "count",
    metrics: ["noro_adult_beds_closed"], noun: "adult beds were closed because of diarrhoea and vomiting or norovirus",
    get: col("noro_adult_beds_closed"),
  },
  {
    key: "noro_adult_free", label: "Unoccupied adult beds closed: D&V or norovirus", tile: "unoccupied adult beds closed: D&V or norovirus",
    unit: "count", metrics: ["noro_adult_beds_closed_unoccupied"],
    noun: "of the adult beds closed because of diarrhoea and vomiting or norovirus were unoccupied",
    get: col("noro_adult_beds_closed_unoccupied"),
  },
  {
    key: "noro_paed", label: "Paediatric beds closed: D&V or norovirus", tile: "children's beds closed: D&V or norovirus", unit: "count",
    metrics: ["noro_paed_beds_closed"], noun: "paediatric beds were closed because of diarrhoea and vomiting or norovirus",
    get: col("noro_paed_beds_closed"),
  },
  {
    key: "noro_paed_free", label: "Unoccupied paediatric beds closed: D&V or norovirus", tile: "unoccupied children's beds closed: D&V or norovirus",
    unit: "count", metrics: ["noro_paed_beds_closed_unoccupied"],
    noun: "of the paediatric beds closed because of diarrhoea and vomiting or norovirus were unoccupied",
    get: col("noro_paed_beds_closed_unoccupied"),
  },
  {
    key: "covid", label: "Beds occupied by COVID-19", tile: "beds occupied by COVID-19", unit: "count",
    metrics: ["covid_beds_occupied"], noun: "beds were occupied by patients with confirmed COVID-19",
    get: col("covid_beds_occupied"),
  },
  {
    key: "absences", label: "Staff absent", tile: "staff absent", unit: "count", metrics: ["staff_absences"],
    noun: "staff were absent from work through sickness or self-isolation", get: col("staff_absences"),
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
  "occupancy", "occ", "open", "spare", "flu", "noro", "rsv", "ls21", "esc", "void",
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
// "guidance" means the workbooks don't, and the wording follows NHS England's
// guidance on the daily situation report, linked from `url`.
// TODO: move these into the data dictionary (ROADMAP module 6, "Wording").
export interface Definition {
  text: string;
  /** "derived": worked out by this site from published figures. */
  source: "footnotes" | "guidance" | "derived";
  /** The NHS England page the wording comes from, for "guidance" definitions. */
  url?: string;
}

/** NHS England's current guidance on the daily situation report web form (last updated 5 August 2024). */
const GUIDANCE_WEB_FORM = "https://www.england.nhs.uk/long-read/process-and-definitions-for-the-daily-situation-report-web-form/";
/** The October 2021 version of the same guidance, which describes escalation beds as strictly temporary. */
const GUIDANCE_2021 = "https://www.england.nhs.uk/wp-content/uploads/2020/12/C1445-process-definitions-daily-situation-report-web-from-october-2021-update.pdf";

/** Definitions of the bed-type measures, which follow one pattern. */
function bedTypeDefinitions(b: BedTypeInfo): Partial<Record<MeasureKey, Definition>> {
  const Words = b.words[0]!.toUpperCase() + b.words.slice(1);
  const defs: Partial<Record<MeasureKey, Definition>> = {
    [bedKey(b.id, "occupancy")]: { source: "footnotes", text: `Occupied ${b.words} as a share of those open. The workbooks call open ${b.unit} "available".` },
    [bedKey(b.id, "occ")]: { source: "footnotes", text: `${Words} occupied, as reported for each day.` },
    [bedKey(b.id, "open")]: { source: "footnotes", text: `${Words} open on the day. The workbooks call these "available".` },
    [bedKey(b.id, "spare")]: { source: "derived", text: `${Words} open but not occupied: open minus occupied.` },
  };
  if (b.hasVoid) {
    defs[bedKey(b.id, "void")] = {
      source: "guidance", url: GUIDANCE_WEB_FORM,
      text: `${Words} that are unoccupied and unavailable to new admissions. The workbooks label them as unavailable to non-COVID admissions. Published from 2022-23 to 2025-26.`,
    };
  }
  return defs;
}

export const DEFINITIONS: Record<MeasureKey, Definition> = {
  ...(Object.assign({}, ...BED_TYPES.filter((b) => b.id !== "ga").map(bedTypeDefinitions)) as Record<MeasureKey, Definition>),
  spare: { source: "derived", text: "G&A beds open but not occupied: open minus occupied. 2021-22 adds up adult and paediatric beds." },
  core: { source: "guidance", url: GUIDANCE_WEB_FORM, text: "The general and acute beds available on the day of reporting, not counting escalation beds. Published from 2023-24 onwards." },
  adult_core: { source: "guidance", url: GUIDANCE_WEB_FORM, text: "The adult general and acute beds available on the day of reporting, not counting escalation beds. Published from 2023-24 onwards." },
  adult_esc: { source: "guidance", url: GUIDANCE_2021, text: "Adult general and acute escalation beds available on the day of reporting: beds opened in response to immediate or growing operational pressure, on a strictly temporary basis. Published from 2023-24 onwards." },
  fluga: { source: "footnotes", text: "G&A beds occupied by patients with laboratory-confirmed influenza." },
  flucc: { source: "footnotes", text: "Critical care beds occupied by patients with laboratory-confirmed influenza." },
  noro_adult: { source: "footnotes", text: "Adult beds closed due to diarrhoea and vomiting or norovirus-like symptoms, whether or not they are occupied." },
  noro_adult_free: { source: "footnotes", text: "Of the adult beds closed due to diarrhoea and vomiting or norovirus-like symptoms, the number that are unoccupied." },
  noro_paed: { source: "footnotes", text: "Paediatric beds closed due to diarrhoea and vomiting or norovirus-like symptoms, whether or not they are occupied." },
  noro_paed_free: { source: "footnotes", text: "Of the paediatric beds closed due to diarrhoea and vomiting or norovirus-like symptoms, the number that are unoccupied." },
  occupancy: { source: "footnotes", text: 'Occupied G&A beds as a share of G&A beds open. The workbooks call open beds "available". Void beds are reported separately and are not part of the calculation. 2021-22 has no total G&A figures, so its totals add up adult and paediatric beds.' },
  occ: { source: "footnotes", text: "G&A beds occupied, as reported for each day. 2021-22 adds up adult and paediatric beds." },
  open: { source: "footnotes", text: 'G&A beds open on the day. The workbooks call these "available". 2021-22 adds up adult and paediatric beds.' },
  flu: { source: "footnotes", text: "G&A beds plus critical care beds occupied by patients with laboratory-confirmed influenza." },
  noro: { source: "footnotes", text: "Adult and paediatric beds closed due to diarrhoea and vomiting or norovirus-like symptoms. This counts closed beds whether or not they are occupied; the number unoccupied is published separately." },
  rsv: { source: "footnotes", text: "Paediatric beds closed due to RSV. The number of those closed beds that are unoccupied is published separately." },
  ls21: { source: "footnotes", text: "Beds occupied by patients with a length of stay of 21 days or more. The Beds page also shows 7 and 14 days or more." },
  esc: { source: "guidance", url: GUIDANCE_2021, text: "G&A escalation beds available on the day of reporting: beds opened in response to immediate or growing operational pressure, on a strictly temporary basis. Published from 2023-24 onwards, alongside core beds." },
  void: { source: "guidance", url: GUIDANCE_WEB_FORM, text: "General and acute beds that are unoccupied and unavailable to new admissions. The workbooks label them as unavailable to non-COVID admissions. Published from 2022-23 to 2025-26." },
  ls7: { source: "footnotes", text: "Beds occupied by patients with a length of stay of 7 days or more. This includes those staying 14 and 21 days or more." },
  ls14: { source: "footnotes", text: "Beds occupied by patients with a length of stay of 14 days or more. This includes those staying 21 days or more." },
  rsvfree: { source: "footnotes", text: "Of the paediatric beds closed due to RSV, the number that are unoccupied." },
  covid: { source: "footnotes", text: "Beds occupied by patients with confirmed COVID-19, as a snapshot at 08:00 on the day. Published from 2026-27 onwards." },
  absences: { source: "footnotes", text: "Staff absent from work through sickness or self-isolation, at acute trusts. Published from 2026-27 onwards." },
  closures: { source: "guidance", url: GUIDANCE_WEB_FORM, text: "Unplanned, unilateral closures of an A&E department to admissions, made without agreement from neighbouring trusts or the ambulance trust. Counts cover the 24 hours from midnight to 23:59:59 on the day before reporting." },
  diverts: { source: "guidance", url: GUIDANCE_WEB_FORM, text: "The number of occasions when an A&E department agreed a temporary move of patients to other A&E departments, for respite and not to meet a clinical need. Counts cover the 24 hours from midnight to 23:59:59 on the day before reporting." },
};

export const SOURCE_TEXT: Record<Definition["source"], string> = {
  footnotes: "Source: workbook footnotes and the data dictionary.",
  guidance: "Source: NHS England guidance on the daily situation report web form, as the workbooks don't define this.",
  derived: "Worked out by this site from the published figures.",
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

/** Gold columns first published in 2026-27, from the workbook's new sheets. */
export const NEW_IN_2026_27: readonly MetricName[] = ["covid_beds_occupied", "staff_absences"];
