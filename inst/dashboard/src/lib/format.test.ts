import { describe, expect, it } from "vitest";
import { MEASURE } from "../data/measures";
import { dDay, dLong, dMed, dShort, delta, fmt, isoWeek } from "./format";
import { parseDate } from "../data/places";

const pct = MEASURE.occupancy;
const count = MEASURE.flu;

describe("fmt()", () => {
  it("shows shares as percentages to one decimal place", () => {
    expect(fmt(pct, 0.95122)).toBe("95.1%");
    expect(fmt(pct, 1)).toBe("100.0%");
  });

  it("rounds counts and adds thousands separators", () => {
    expect(fmt(count, 1234.6)).toBe("1,235");
    expect(fmt(count, 0)).toBe("0");
  });

  it("says 'no data' for a missing value", () => {
    expect(fmt(count, null)).toBe("no data");
    expect(fmt(pct, undefined)).toBe("no data");
  });
});

describe("delta()", () => {
  it("gives changes in shares as percentage points", () => {
    expect(delta(pct, 0.951, 0.934)).toEqual({ dir: "up", text: "up 1.7 points", glyph: "▲" });
    expect(delta(pct, 0.9, 0.912)).toEqual({ dir: "down", text: "down 1.2 points", glyph: "▼" });
  });

  it("calls a change too small to show 'no change'", () => {
    // Under 0.05 points rounds to 0.0; under 0.5 beds rounds to 0.
    expect(delta(pct, 0.5, 0.5004)?.text).toBe("no change");
    expect(delta(pct, 0.5, 0.501)?.text).toBe("down 0.1 points");
    expect(delta(count, 10, 10.4)).toEqual({ dir: "same", text: "no change", glyph: "●" });
    expect(delta(count, 10, 9)?.text).toBe("up 1");
  });

  it("formats large changes in counts", () => {
    expect(delta(count, 1000, 2500)?.text).toBe("down 1,500");
  });

  it("gives no change when either value is missing", () => {
    expect(delta(count, null, 5)).toBeNull();
    expect(delta(count, 5, undefined)).toBeNull();
  });
});

describe("date formats", () => {
  const d = new Date("2024-12-03T00:00:00Z");
  it("formats in UTC, with no comma after the weekday", () => {
    expect(dLong.format(d)).toBe("Tue 3 Dec 2024");
    expect(dMed.format(d)).toBe("3 Dec 2024");
    expect(dShort.format(d)).toBe("3 Dec");
  });
});

describe("dates", () => {
  it("writes the weekday in full", () => {
    expect(dDay.format(parseDate("2026-11-29"))).toBe("Sunday, 29 Nov 2026");
  });

  it("gives ISO weeks, Monday to Sunday, as lubridate::isoweek() does", () => {
    expect(isoWeek(parseDate("2026-12-31"))).toEqual({ year: 2026, week: 53 });
    expect(isoWeek(parseDate("2027-01-03"))).toEqual({ year: 2026, week: 53 });
    expect(isoWeek(parseDate("2027-01-04"))).toEqual({ year: 2027, week: 1 });
    expect(isoWeek(parseDate("2026-01-01"))).toEqual({ year: 2026, week: 1 });
    expect(isoWeek(parseDate("2025-12-29"))).toEqual({ year: 2026, week: 1 });
    expect(isoWeek(parseDate("2025-11-24"))).toEqual({ year: 2025, week: 48 });
    expect(isoWeek(parseDate("2025-11-30"))).toEqual({ year: 2025, week: 48 });
  });
});
