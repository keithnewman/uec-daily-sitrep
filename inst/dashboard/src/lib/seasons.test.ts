import { describe, expect, it } from "vitest";
import { MEASURE } from "../data/measures";
import { parseDate, type DayRow } from "../data/places";
import { buildSeries, fromFrame, latest, sameWeekdayYearsEarlier, toFrame, weekMean } from "./seasons";

const d = parseDate;

describe("season alignment", () => {
  it("keeps the day and month by calendar date, and drops 29 February", () => {
    expect(toFrame(d("2024-12-01"), 1, false)).toEqual(d("2025-12-01"));
    expect(toFrame(d("2024-02-29"), 2, false)).toBeNull();
    expect(fromFrame(d("2026-03-29"), 1, false)).toEqual(d("2025-03-29"));
  });

  it("moves 364 days a season by weekday, so weekdays match", () => {
    const x = toFrame(d("2024-11-25"), 1, true) as Date; // a Monday
    expect(x).toEqual(d("2025-11-24"));
    expect(x.getUTCDay()).toBe(1);
    expect(fromFrame(x, 1, true)).toEqual(d("2024-11-25"));
  });
});

const rows = (start: string, values: (number | null)[]): DayRow[] =>
  values.map((v, i) => ({ date: new Date(d(start).getTime() + i * 864e5), long_stay_21_days: v }));

describe("buildSeries()", () => {
  const cur = { season: "2025-26", yearEnd: 2026, rows: rows("2025-11-24", [1, 2, 3]) };
  const prev = [
    { season: "2023-24", yearEnd: 2024, rows: rows("2023-11-24", [5, 6, 7]) },
    { season: "2022-23", yearEnd: 2023, rows: rows("2022-11-24", [null, null, null]) },
  ];
  const all = ["2024-25", "2023-24", "2022-23"];

  it("keeps each season's style slot and leaves out seasons with no values", () => {
    const s = buildSeries(cur, prev, all, MEASURE.ls21, false);
    expect(s.map((x) => x.season)).toEqual(["2025-26", "2023-24"]);
    expect(s[1]?.slot).toBe(1);
    expect(s[1]?.k).toBe(2);
    expect(s[1]?.points[0]?.x).toEqual(d("2025-11-24"));
    expect(s[1]?.points[0]?.date).toEqual(d("2023-11-24"));
  });

  it("finds the latest reported value", () => {
    expect(latest(rows("2025-11-24", [4, 9, null]), MEASURE.ls21)?.v).toBe(9);
    expect(latest(rows("2025-11-24", [null]), MEASURE.ls21)).toBeNull();
  });
});

describe("weekMean()", () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const rows: DayRow[] = [
    { date: d("2025-12-07"), ga_total_beds_open: 100 },
    { date: d("2025-12-08"), ga_total_beds_open: 10 },
    { date: d("2025-12-10"), ga_total_beds_open: null },
    { date: d("2025-12-14"), ga_total_beds_open: 20 },
  ];
  const get = (r: DayRow) => r.ga_total_beds_open ?? null;

  it("averages the reported days of the 7 days to the end date", () => {
    expect(weekMean(rows, d("2025-12-14"), get)).toEqual({ mean: 15, days: 2 });
  });

  it("is null when no day in the week has a figure", () => {
    expect(weekMean(rows, d("2025-12-31"), get)).toBeNull();
  });
});

describe("sameWeekdayYearsEarlier()", () => {
  const days = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 864e5);

  it("gives the same weekday nearest the same date a year earlier", () => {
    expect(sameWeekdayYearsEarlier(d("2026-12-31"))).toEqual(d("2026-01-01")); // Thursdays
    expect(sameWeekdayYearsEarlier(d("2025-12-03"))).toEqual(d("2024-12-04")); // Wednesdays
  });

  it("is 2 days later in the calendar across 29 February, and handles 29 February itself", () => {
    expect(sameWeekdayYearsEarlier(d("2025-03-01"))).toEqual(d("2024-03-02"));
    expect(sameWeekdayYearsEarlier(d("2024-02-29"))).toEqual(d("2023-03-02"));
    expect(sameWeekdayYearsEarlier(d("2028-02-29"), 4)).toEqual(d("2024-02-27"));
  });

  it("keeps the weekday and stays within 3 days of the calendar date, however far back", () => {
    for (let t = d("2026-11-23").getTime(); t < d("2027-05-01").getTime(); t += 864e5) {
      const x = new Date(t);
      for (const k of [1, 2, 3, 4, 5]) {
        const e = sameWeekdayYearsEarlier(x, k);
        expect(e.getUTCDay()).toBe(x.getUTCDay());
        const calendar = new Date(Date.UTC(x.getUTCFullYear() - k, x.getUTCMonth(), x.getUTCDate()));
        expect(Math.abs(days(e, calendar))).toBeLessThanOrEqual(3);
      }
      expect(days(x, sameWeekdayYearsEarlier(x))).toBe(364);
    }
  });
});
