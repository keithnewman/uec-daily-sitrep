// Small hand-made seasons for component tests.
import { MEASURE, type MeasureKey } from "../data/measures";
import type { DayRow } from "../data/places";
import { buildSeries, type SeasonRows } from "../lib/seasons";

const DAY = 864e5;

/** Daily rows from `start` for `n` days; `row(i)` gives day i's metrics. */
export function seasonRows(season: string, start: string, n: number, row: (i: number) => Partial<DayRow>): SeasonRows {
  const t0 = new Date(`${start}T00:00:00Z`).getTime();
  return {
    season,
    yearEnd: Number(season.slice(0, 4)) + 1,
    rows: Array.from({ length: n }, (_, i) => ({ ...row(i), date: new Date(t0 + i * DAY) })),
  };
}

/**
 * Two seasons of occupancy. 2025-26 runs 24 Nov to 14 Dec 2025 with 900 + i of
 * 1,000 beds occupied (90.0% to 92.0%). 2024-25 runs 24 Nov to 10 Dec 2024 with
 * 880 + i (88.0% to 89.6%), so it ends before the current season does.
 */
export function twoSeasons(key: MeasureKey = "occupancy", byWeekday = false) {
  const current = seasonRows("2025-26", "2025-11-24", 21, (i) => ({ ga_total_beds_open: 1000, ga_total_beds_occupied: 900 + i }));
  const previous = seasonRows("2024-25", "2024-11-24", 17, (i) => ({ ga_total_beds_open: 1000, ga_total_beds_occupied: 880 + i }));
  return buildSeries(current, [previous], ["2024-25"], MEASURE[key], byWeekday);
}
