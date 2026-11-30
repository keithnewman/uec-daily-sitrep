import { describe, expect, it } from "vitest";
import { warningsFor, type Shown } from "./issues";
import { MEASURE } from "./measures";
import { parseDate } from "./places";
import type { TrustsRow, ValidationIssuesRow } from "./schema.gen";

const trust = (trust_code: string, trust_name: string, region: string): TrustsRow =>
  ({ trust_code, trust_name, region }) as TrustsRow;
const TRUSTS = [trust("RAL", "Royal Free London NHS Foundation Trust", "London"), trust("RH5", "Somerset NHS Foundation Trust", "South West")];

const over = (season: string, date: string, trust_code: string, region: string, pair: string, value: number, limit: number): ValidationIssuesRow => ({
  check: "occupied_exceeds_open",
  season,
  date: parseDate(date),
  trust_code,
  region,
  metrics: `${pair}_open; ${pair}_occupied`,
  value,
  limit,
});
const sum = (season: string, date: string, metric: string, value: number, limit: number): ValidationIssuesRow => ({
  check: "trust_sum_vs_england",
  season,
  date: parseDate(date),
  trust_code: null,
  region: null,
  metrics: metric,
  value,
  limit,
});

const ISSUES = [
  over("2025-26", "2025-12-03", "RAL", "London", "ga_total_beds", 925, 920),
  over("2021-22", "2022-01-10", "RH5", "South West", "ga_adult_beds", 610, 600),
  sum("2024-25", "2024-12-20", "flu_ga_beds_occupied", 120, 100),
];
const occ = (seasons: string[], dates?: Date[]): Shown => ({ measure: MEASURE.occupancy, seasons, dates });

describe("warningsFor()", () => {
  it("describes a trust reporting more beds occupied than open", () => {
    expect(warningsFor(ISSUES, "ENG", [occ(["2025-26"])], TRUSTS)).toEqual([
      {
        key: "occupied_exceeds_open 2025-12-03 RAL ga_total_beds_open; ga_total_beds_occupied",
        text: "Royal Free London NHS Foundation Trust (RAL), 3 Dec 2025: 925 general and acute beds were reported occupied, but only 920 open.",
        affects: ["G&A bed occupancy"],
      },
    ]);
  });

  it("describes trusts adding up to more than the England figure", () => {
    const [w, ...rest] = warningsFor(ISSUES, "ENG", [{ measure: MEASURE.flu, seasons: ["2024-25"] }], TRUSTS);
    expect(rest).toEqual([]);
    expect(w?.text).toBe(
      "England, 20 Dec 2024, G&A beds occupied by patients with laboratory-confirmed flu: the trusts add up to 120, but the published England figure is 100.",
    );
    expect(w?.affects).toEqual(["Beds occupied by lab-confirmed flu"]);
  });

  it("counts adult and paediatric figures in 2021-22's derived total G&A beds", () => {
    // Total G&A occupancy uses only ga_total_* columns, but in 2021-22 those are adult plus paediatric.
    expect(warningsFor(ISSUES, "ENG", [occ(["2021-22"])], TRUSTS).map((w) => w.text)).toEqual([
      "Somerset NHS Foundation Trust (RH5), 10 Jan 2022: 610 adult general and acute beds were reported occupied, but only 600 open.",
    ]);
    // In any other season, an adult failure doesn't touch the total.
    const adult = [{ ...ISSUES[1]!, season: "2023-24", date: parseDate("2024-01-10") }];
    expect(warningsFor(adult, "ENG", [occ(["2023-24"])], TRUSTS)).toEqual([]);
  });

  it("keeps a region's and a trust's warnings to their own trusts", () => {
    const shown = [occ(["2025-26", "2021-22"])];
    expect(warningsFor(ISSUES, "R:London", shown, TRUSTS).map((w) => w.key)).toEqual([expect.stringContaining(" RAL ")]);
    expect(warningsFor(ISSUES, "R:South West", shown, TRUSTS).map((w) => w.key)).toEqual([expect.stringContaining(" RH5 ")]);
    expect(warningsFor(ISSUES, "RH5", shown, TRUSTS).map((w) => w.key)).toEqual([expect.stringContaining(" RH5 ")]);
    // England-level sums belong to England only.
    const flu = [{ measure: MEASURE.flu, seasons: ["2024-25"] }];
    expect(warningsFor(ISSUES, "R:London", flu, TRUSTS)).toEqual([]);
  });

  it("matches single days shown, without their whole season", () => {
    expect(warningsFor(ISSUES, "ENG", [occ([], [parseDate("2025-12-03")])], TRUSTS)).toHaveLength(1);
    expect(warningsFor(ISSUES, "ENG", [occ([], [parseDate("2025-12-04")])], TRUSTS)).toEqual([]);
  });

  it("lists each measure affected once, and leaves out seasons not shown", () => {
    const shown = [occ(["2025-26"]), occ(["2025-26"]), { measure: MEASURE.open, seasons: ["2025-26"] }, { measure: MEASURE.flu, seasons: ["2025-26"] }];
    expect(warningsFor(ISSUES, "ENG", shown, TRUSTS).map((w) => w.affects)).toEqual([["G&A bed occupancy", MEASURE.open.label]]);
    expect(warningsFor(ISSUES, "ENG", [occ(["2024-25"])], TRUSTS)).toEqual([]);
  });

  it("falls back to the trust code when the trust isn't in the list", () => {
    expect(warningsFor(ISSUES.slice(0, 1), "ENG", [occ(["2025-26"])], [])[0]?.text).toMatch(/^RAL \(RAL\), 3 Dec 2025/);
  });
});
