// Number and date formatting, and week/year comparisons.
import type { Measure } from "../data/measures";

export const nf = new Intl.NumberFormat("en-GB");
const utc = { timeZone: "UTC" } as const;
export const dMed = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", ...utc });
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", ...utc });
/** "Tue 3 Dec 2024": built by hand, as some ICU versions add a comma after the weekday. */
export const dLong = { format: (d: Date) => `${weekday.format(d)} ${dMed.format(d)}` };
export const dShort = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", ...utc });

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
