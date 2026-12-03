// Consistency checks on the measure tables. Most measures are generated (BED_TYPES),
// and a measure's `metrics` decide which data-quality warnings a view shows, so a
// slip here would go unnoticed on the page.
import { describe, expect, it } from "vitest";
import { SAME_WEEK } from "../components/SameWeek";
import { BED_TYPES, bedKey, DEFINITIONS, HEADLINE, MEASURE, MEASURES, OVERVIEW_MENU, SMALL_MULTIPLES, type MeasureKey } from "./measures";
import { parseDate, TRUST_TABLES, type DayRow } from "./places";
import { METRIC_DESCRIPTIONS, TABLE_COLUMNS, type MetricName } from "./schema.gen";

const METRICS = Object.keys(METRIC_DESCRIPTIONS) as MetricName[];
/** Every metric set to a value that makes every measure defined: 100 open, 60 of anything else. */
const filled = (only: (c: MetricName) => boolean): DayRow =>
  Object.fromEntries([["date", parseDate("2025-12-14")], ...METRICS.filter(only).map((c) => [c, /_open$/.test(c) ? 100 : 60])]) as DayRow;

describe("the measure tables", () => {
  it("have one measure per key", () => {
    const keys = MEASURES.map((m) => m.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(MEASURE[k].key).toBe(k);
  });

  it.each(MEASURES.map((m) => [m.key, m] as const))("%s uses gold columns, in every table a view reads it from", (_, m) => {
    expect(m.metrics.length).toBeGreaterThan(0);
    for (const c of m.metrics) {
      expect(METRICS).toContain(c);
      // A&E figures come from ae_daily and staff figures from staff_daily (the views that
      // show them read those tables); everything else from the default trust tables, and
      // the region and England tables for those places.
      const own = c.startsWith("ae_") ? "ae_daily" : c.startsWith("staff_") ? "staff_daily" : null;
      const tables = own === "ae_daily" ? [own] : [...(own ? [own] : TRUST_TABLES), "region_daily", "england_daily"];
      const holding = tables.filter((t) => TABLE_COLUMNS[t]?.includes(c));
      expect(holding.length, `${c} in ${tables.join(", ")}`).toBe(own === "ae_daily" ? 1 : 3);
    }
  });

  it.each(MEASURES.map((m) => [m.key, m] as const))("%s reads exactly the columns it lists", (_, m) => {
    // Given only its own columns it has a value; given every column but its own, none.
    // So data-quality warnings, which match on `metrics`, cover what the chart draws.
    expect(m.get(filled((c) => m.metrics.includes(c)))).not.toBeNull();
    expect(m.get(filled((c) => !m.metrics.includes(c)))).toBeNull();
  });

  it("give every measure a definition, with a source page for guidance", () => {
    for (const m of MEASURES) {
      const d = DEFINITIONS[m.key];
      expect(d?.text, m.key).toBeTruthy();
      if (d?.source === "guidance") expect(d.url, m.key).toMatch(/^https:\/\/www\.england\.nhs\.uk\//);
      else expect(d?.url, m.key).toBeUndefined();
    }
    expect(Object.keys(DEFINITIONS).sort()).toEqual(MEASURES.map((m) => m.key).sort());
  });

  it("give every bed type its occupancy, occupied, open and spare measures, and void where published", () => {
    for (const b of BED_TYPES) {
      const keys: MeasureKey[] = [bedKey(b.id, "occupancy"), bedKey(b.id, "occ"), bedKey(b.id, "open"), bedKey(b.id, "spare")];
      for (const k of keys) expect(MEASURE[k], k).toBeDefined();
      expect(MEASURE[bedKey(b.id, "occupancy")].unit).toBe("pct");
      expect(MEASURE[bedKey(b.id, "open")].metrics).toEqual([`${b.prefix}open`]);
      expect(MEASURE[bedKey(b.id, "occ")].metrics).toEqual([`${b.prefix}occupied`]);
      expect(MEASURE[bedKey(b.id, "void")] !== undefined, `${b.id} void`).toBe(b.hasVoid);
      // Core and escalation columns exist for exactly the types that say they publish them.
      const stem = b.prefix.replace(/beds_$/, "");
      expect(METRICS.includes(`${stem}core_beds_open` as MetricName), `${b.id} core`).toBe(b.hasCore);
      expect(METRICS.includes(`${stem}escalation_beds_open` as MetricName), `${b.id} escalation`).toBe(b.hasCore);
    }
  });

  it("work out spare beds as open minus occupied, and occupancy as a share", () => {
    const row = { date: parseDate("2025-12-14"), ga_total_beds_open: 100, ga_total_beds_occupied: 94, cc_adult_beds_open: 40, cc_adult_beds_occupied: 42 };
    expect(MEASURE.spare.get(row)).toBe(6);
    expect(MEASURE.occupancy.get(row)).toBeCloseTo(0.94);
    expect(MEASURE.cc_spare.get(row)).toBe(-2);
    expect(MEASURE.cc_occupancy.get({ ...row, cc_adult_beds_open: 0 })).toBeNull();
  });

  it("only name real measures in the menus and fixed lists", () => {
    for (const k of [...OVERVIEW_MENU, ...HEADLINE, ...SMALL_MULTIPLES, ...SAME_WEEK]) expect(MEASURE[k], k).toBeDefined();
    expect(new Set(OVERVIEW_MENU).size).toBe(OVERVIEW_MENU.length);
  });
});
