import { describe, expect, it } from "vitest";
import { add, MEASURE } from "../data/measures";
import { parseDate, type DayRow } from "../data/places";
import { delta } from "./format";
import { summarise } from "./summary";

const rows = (start: string, n: number, occ: number, open = 1000): DayRow[] =>
  Array.from({ length: n }, (_, i) => ({
    date: new Date(parseDate(start).getTime() + i * 864e5),
    ga_total_beds_occupied: occ + i,
    ga_total_beds_open: open,
  }));

describe("measures", () => {
  it("adds values like gold does: missing parts left out, missing when all are", () => {
    expect(add(1, null, 2)).toBe(3);
    expect(add(null, undefined)).toBeNull();
  });

  it("computes occupancy and its counts, and nothing without open beds", () => {
    const r: DayRow = { date: parseDate("2025-12-01"), ga_total_beds_occupied: 900, ga_total_beds_open: 1000 };
    expect(MEASURE.occupancy.get(r)).toBeCloseTo(0.9);
    expect(MEASURE.occupancy.detail?.(r)).toBe("900 of 1,000 beds");
    expect(MEASURE.occupancy.get({ ...r, ga_total_beds_open: null })).toBeNull();
  });

  it("describes changes, and gives no change for a missing comparison", () => {
    expect(delta(MEASURE.occupancy, 0.92, 0.9)?.text).toBe("up 2.0 points");
    expect(delta(MEASURE.flu, 10, 42)?.text).toBe("down 32");
    expect(delta(MEASURE.flu, 10, null)).toBeNull();
  });
});

describe("summarise()", () => {
  it("includes week and year comparisons when there are figures for them", () => {
    const txt = summarise({
      m: MEASURE.occupancy,
      current: { season: "2025-26", rows: rows("2025-11-24", 10, 900) },
      previous: { season: "2024-25", rows: rows("2024-11-24", 12, 950) },
      placeIn: "in England",
      byWeekday: false,
    });
    expect(txt).toContain("On 3 Dec 2025, 90.9% of open general and acute beds were occupied in England");
    expect(txt).toContain("up 0.7 points on a week earlier");
    expect(txt).toContain("909 occupied beds out of 1,000 open");
    expect(txt).toContain("On Tue 3 Dec 2024, the same date a year earlier, the figure was 95.9%.");
  });

  it("leaves out comparisons with no figure, as in a season's first week", () => {
    const txt = summarise({
      m: MEASURE.occupancy,
      current: { season: "2025-26", rows: rows("2025-11-24", 3, 900) },
      placeIn: "in England",
      byWeekday: false,
    });
    expect(txt).not.toContain("week earlier");
    expect(txt).not.toContain("year earlier");
  });

  it("gives the highest figure so far this season, not a peak", () => {
    const falling = rows("2025-11-24", 5, 900).map((r, i) => ({ ...r, ga_total_beds_occupied: 950 - i * 10 }));
    const txt = summarise({
      m: MEASURE.occupancy,
      current: { season: "2025-26", rows: falling },
      placeIn: "in England",
      byWeekday: false,
    });
    expect(txt).toContain("The highest figure so far this season was 95.0%, on 24 Nov 2025.");
    expect(txt).not.toContain("peak");
  });

  it("says when the latest figure is the highest so far", () => {
    const txt = summarise({
      m: MEASURE.occupancy,
      current: { season: "2025-26", rows: rows("2025-11-24", 5, 900) },
      placeIn: "in England",
      byWeekday: false,
    });
    expect(txt).toMatch(/ That is the highest so far this season\.$/);
  });

  it("says when a place reported nothing", () => {
    const txt = summarise({
      m: MEASURE.rsv,
      current: { season: "2025-26", rows: rows("2025-11-24", 3, 900) },
      placeIn: "at Trust X",
      byWeekday: false,
    });
    expect(txt).toBe("No figures were reported for this measure at Trust X in 2025-26.");
  });
});
