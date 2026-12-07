// Number and date formatting, and week/year comparisons.
import type { Measure } from "../data/measures";

export const nf = new Intl.NumberFormat("en-GB");
const utc = { timeZone: "UTC" } as const;
export const dMed = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", ...utc });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", ...utc });
/** "Tue 3 Dec 2024": built by hand, as some ICU versions add a comma after the weekday. */
export const dLong = { format: (d: Date) => `${weekday.format(d)} ${dMed.format(d)}` };
export const dShort = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...utc });
const weekdayLong = new Intl.DateTimeFormat("en-GB", { weekday: "long", ...utc });
/** "Sunday, 29 Nov 2026", built by hand like dLong. */
export const dDay = { format: (d: Date) => `${weekdayLong.format(d)}, ${dMed.format(d)}` };

/**
 * The ISO 8601 week of a (UTC midnight) date: weeks run Monday to Sunday, and
 * week 1 is the one with the year's first Thursday, as UKHSA reports use. A
 * year has 52 or 53 weeks, and days around New Year can belong to the
 * neighbouring year's weeks. For labels only: comparisons between seasons
 * match the day of the week, not the week number.
 */
export function isoWeek(date: Date): { year: number; week: number } {
  const day = (date.getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  const thursday = new Date(date.getTime() + (3 - day) * 864e5);
  const year = thursday.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  return { year, week: Math.floor((thursday.getTime() - jan1) / (7 * 864e5)) + 1 };
}

/** "week 50", or "week 1 of 2026" when the ISO week belongs to another calendar year. */
export function weekLabel(date: Date): string {
  const { year, week } = isoWeek(date);
  return year === date.getUTCFullYear() ? `week ${week}` : `week ${week} of ${year}`;
}

export function fmt(m: Measure, v: number | null | undefined): string {
  if (v == null) return "no data";
  return m.unit === "pct" ? `${(v * 100).toFixed(1)}%` : nf.format(Math.round(v));
}

export interface Delta {
  dir: "up" | "down" | "same";
  /** e.g. "up 0.6 points" or "down 32" */
  text: string;
  glyph: "▲" | "▼" | "●";
}

/** The change from `before` to `now`, or null when either is missing. */
export function delta(m: Measure, now: number | null | undefined, before: number | null | undefined): Delta | null {
  if (now == null || before == null) return null;
  const d = m.unit === "pct" ? (now - before) * 100 : now - before;
  const same = Math.abs(d) < (m.unit === "pct" ? 0.05 : 0.5);
  const size = m.unit === "pct" ? `${Math.abs(d).toFixed(1)} points` : nf.format(Math.abs(Math.round(d)));
  if (same) return { dir: "same", text: "no change", glyph: "●" };
  return d > 0
    ? { dir: "up", text: `up ${size}`, glyph: "▲" }
    : { dir: "down", text: `down ${size}`, glyph: "▼" };
}
