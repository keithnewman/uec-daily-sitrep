import { describe, expect, it } from "vitest";
import { BED_TYPES, type BedType } from "../data/measures";
import { parseDate, type DayRow } from "../data/places";
import { openBedParts } from "./composition";

const type = (id: BedType) => BED_TYPES.find((b) => b.id === id)!;
const day = (values: Omit<DayRow, "date">): DayRow => ({ date: parseDate("2025-12-14"), ...values });
const values = (c: { parts: { name: string; value: number }[] } | null) => c?.parts.map((p) => [p.name, p.value]);

describe("openBedParts()", () => {
  const ga = day({
    ga_total_beds_open: 100, ga_total_beds_occupied: 90, ga_total_beds_void: 4,
    ga_total_core_beds_open: 92, ga_total_escalation_beds_open: 8,
  });

  it("splits G&A beds into occupied, void and free, and core and escalation", () => {
    const { use, kind } = openBedParts(type("ga"), ga);
    expect(values(use)).toEqual([["Occupied", 90], ["Void", 4], ["Free", 6]]);
    expect(use?.total).toBe(100);
    expect(use?.note).toBe("Void beds are open but can't take non-COVID admissions. Free beds are open, unoccupied and not void.");
    expect(values(kind)).toEqual([["Core", 92], ["Escalation", 8], ["Other / unexplained", 0]]);
    expect(kind?.note).toMatch(/^Core beds are a trust's usual bed base/);
  });

  it("shows free beds as 0 when occupied and void beds are more than those open", () => {
    const { use } = openBedParts(type("ga"), { ...ga, ga_total_beds_void: 15 });
    expect(values(use)).toEqual([["Occupied", 90], ["Void", 15], ["Free", 0]]);
    expect(use?.note).toContain("On this day the beds reported occupied and void were more than those open, so free shows as 0.");
  });

  it("explains core and escalation beds short of, or over, the open beds", () => {
    const short = openBedParts(type("ga"), { ...ga, ga_total_core_beds_open: 87 }).kind;
    expect(values(short)).toEqual([["Core", 87], ["Escalation", 8], ["Other / unexplained", 5]]);
    expect(short?.note).toMatch(/^Core and escalation beds don't add up to the open beds\./);
    const over = openBedParts(type("ga"), { ...ga, ga_total_core_beds_open: 95 }).kind;
    expect(values(over)).toEqual([["Core", 95], ["Escalation", 8], ["Other / unexplained", 0]]);
    expect(over?.note).toBe("Core and escalation beds add up to more than the open beds on this day, so other / unexplained shows as 0.");
  });

  it("uses the adult G&A core and escalation columns for adult beds", () => {
    const { kind } = openBedParts(type("adult"), day({
      ga_adult_beds_open: 80, ga_adult_beds_occupied: 70, ga_adult_core_beds_open: 75, ga_adult_escalation_beds_open: 5,
    }));
    expect(values(kind)).toEqual([["Core", 75], ["Escalation", 5], ["Other / unexplained", 0]]);
  });

  it("has occupied and spare, and no kind of bed, where there are no void or core beds", () => {
    const { use, kind } = openBedParts(type("cc"), day({ cc_adult_beds_open: 40, cc_adult_beds_occupied: 42 }));
    expect(values(use)).toEqual([["Occupied", 42], ["Spare", 0]]);
    expect(use?.note).toBe("Spare beds are open but not occupied. On this day the beds reported occupied were more than those open, so spare shows as 0.");
    expect(kind).toBeNull();
    expect(openBedParts(type("nicu"), day({ nicu_cots_open: 10, nicu_cots_occupied: 7 })).use?.note).toBe("Spare cots are open but not occupied.");
  });

  it("leaves out the kind of bed on a day without core or escalation figures", () => {
    expect(openBedParts(type("ga"), { ...ga, ga_total_escalation_beds_open: null }).kind).toBeNull();
  });

  it("has nothing to show without an open or occupied figure", () => {
    expect(openBedParts(type("ga"), { ...ga, ga_total_beds_occupied: null })).toEqual({ use: null, kind: null });
    expect(openBedParts(type("picu"), day({}))).toEqual({ use: null, kind: null });
  });
});
