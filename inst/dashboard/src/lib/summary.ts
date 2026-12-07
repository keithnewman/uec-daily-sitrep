// Text summaries and notes for charts, generated from the data.
import { DERIVED_TOTAL_SEASONS, MEASURE, NEW_IN_2026_27, type Measure } from "../data/measures";
import type { DayRow } from "../data/places";
import { dDay, dMed, delta, fmt, nf } from "./format";
import { latest, sameWeekdayYearsEarlier, valueOn } from "./seasons";

const DAY = 864e5;

export interface SummaryInput {
  m: Measure;
  current: { season: string; rows: DayRow[] };
  /** The previous season, for the year-earlier comparison (always loaded). */
  previous?: { season: string; rows: DayRow[] };
  placeIn: string;
}

/**
 * One paragraph: latest value, week and year comparisons, and the highest
 * figure so far this season. It isn't called a peak: a peak can only be judged
 * once the season is over, and some seasons have two.
 */
export function summarise({ m, current, previous, placeIn }: SummaryInput): string {
  const last = latest(current.rows, m);
  if (!last) return `No figures were reported for this measure ${placeIn} in ${current.season}.`;
  let txt = `On ${dDay.format(last.date)}, ${fmt(m, last.v)} ${m.noun} ${placeIn}`;
  const week = delta(m, last.v, valueOn(current.rows, new Date(last.date.getTime() - 7 * DAY), m));
  txt += week ? `, ${week.dir === "same" ? "unchanged from" : `${week.text} on`} a week earlier.` : ".";
  if (m.key === "occupancy" && last.row.ga_total_beds_occupied != null && last.row.ga_total_beds_open != null) {
    txt += ` That is ${nf.format(last.row.ga_total_beds_occupied)} occupied beds out of ${nf.format(last.row.ga_total_beds_open)} open.`;
  }
  if (previous) {
    // Always the same day of the week, whatever the charts' alignment: daily
    // figures have a weekly pattern.
    const d = sameWeekdayYearsEarlier(last.date);
    const v = valueOn(previous.rows, d, m);
    if (v != null) {
      txt += ` A year earlier, on ${dDay.format(d)} (the same day of the week), the figure was ${fmt(m, v)}.`;
    }
  }
  let high = last;
  for (const row of current.rows) {
    const v = m.get(row);
    if (v != null && v > high.v) high = { date: row.date, v, row };
  }
  txt +=
    high === last
      ? " That is the highest so far this season."
      : ` The highest figure so far this season was ${fmt(m, high.v)}, on ${dMed.format(high.date)}.`;
  return txt;
}

export interface NotesInput {
  m: Measure;
  currentRows: DayRow[];
  visibleSeasons: string[];
  byWeekday: boolean;
  isTrust: boolean;
  mergers: { name: string; code: string; on: Date }[];
}

/** Notes under a chart: definitions in context, data caveats and mergers. */
export function chartNotes({ m, currentRows, visibleSeasons, byWeekday, isTrust, mergers }: NotesInput): string[] {
  const notes: string[] = [];
  const hasPrevious = visibleSeasons.length > 1;
  if (m.key === "occupancy") {
    const voids = currentRows.map((r) => r.ga_total_beds_void).filter((v): v is number => v != null);
    const lv = latest(currentRows, MEASURE.void);
    notes.push(
      lv
        ? `Occupancy is occupied beds divided by open beds. Void beds (unavailable to non-COVID admissions) are not part of the calculation: there were ${nf.format(lv.v)} on ${dMed.format(lv.date)}, and between ${Math.min(...voids)} and ${Math.max(...voids)} a day this season.`
        : "Occupancy is occupied beds divided by open beds. Void beds are not part of the calculation.",
    );
  }
  if (m.metrics.some((c) => c.startsWith("ga_total_beds_"))) {
    const derived = DERIVED_TOTAL_SEASONS.filter((s) => visibleSeasons.includes(s));
    if (derived.length) notes.push(`${derived.join(", ")} has no total G&A figures, so its line adds up adult and paediatric beds.`);
  }
  if (m.key === "flu") notes.push("Counts general and acute beds and critical care beds occupied by laboratory-confirmed cases of influenza.");
  if (m.metrics.some((c) => c.endsWith("_void"))) notes.push("Void beds were published from 2022-23 to 2025-26 only.");
  if (m.metrics.some((c) => NEW_IN_2026_27.includes(c)) && hasPrevious) {
    notes.push("Published only since 2026-27, so earlier seasons have no line.");
  }
  if (m.metrics.some((c) => /_(core|escalation)_beds_open$/.test(c)) && hasPrevious) {
    notes.push(`${m.metrics.some((c) => c.includes("_core_")) ? "Core" : "Escalation"} beds have been published only since 2023-24.`);
  }
  if (isTrust) {
    notes.push("Days this trust didn't report show as gaps in the line, not zeros.");
    for (const g of mergers) {
      notes.push(`${g.name} (${g.code}) merged into this trust on ${dMed.format(g.on)}. Earlier figures cover this trust alone, so expect a step change at the merger.`);
    }
  }
  if (byWeekday && hasPrevious) {
    notes.push("Previous seasons are lined up by day of the week, so their dates drift by a day or two a year. Hover text and the table show each point's real date.");
  }
  return notes;
}
