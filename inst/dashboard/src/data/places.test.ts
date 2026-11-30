import { describe, expect, it } from "vitest";
import type { SeasonEntry } from "./load";
import { ENGLAND, filesFor, isoDate, placeIn, placeName, placeOptions, regionPlace, rowsFor } from "./places";
import type { TrustsRow } from "./schema.gen";

const file = (path: string) => ({ path, md5: "", rows: 0 });
const season: SeasonEntry = {
  season: "2025-26",
  year_end: 2026,
  period_start: "2025-11-24",
  period_end: "2025-11-27",
  published: "2025-12-04",
  source_url: "",
  pipeline_version: "",
  built_at: "",
  files: {
    england_daily: file("england_daily/season=2025-26.parquet"),
    region_daily: file("region_daily/season=2025-26.parquet"),
    beds_daily: file("beds_daily/season=2025-26.parquet"),
    illness_daily: file("illness_daily/season=2025-26.parquet"),
  },
};
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("filesFor()", () => {
  it("picks the gold tables each kind of place needs", () => {
    expect(filesFor(ENGLAND, season)).toEqual(["england_daily/season=2025-26.parquet"]);
    expect(filesFor(regionPlace("London"), season)).toEqual(["region_daily/season=2025-26.parquet"]);
    expect(filesFor("RAL", season)).toEqual(["beds_daily/season=2025-26.parquet", "illness_daily/season=2025-26.parquet"]);
  });

  it("says which table is missing from the manifest", () => {
    const noBeds = { ...season, files: { ...season.files, beds_daily: undefined } } as unknown as SeasonEntry;
    expect(() => filesFor("RAL", noBeds)).toThrow("The manifest has no beds_daily file for 2025-26.");
  });
});

describe("rowsFor()", () => {
  const tables = new Map<string, Record<string, unknown>[]>([
    [
      "beds_daily/season=2025-26.parquet",
      [
        { date: d("2025-11-24"), trust_code: "RAL", ga_total_beds_open: 100 },
        { date: d("2025-11-24"), trust_code: "RH5", ga_total_beds_open: 50 },
        // RAL doesn't report on the 25th.
        { date: d("2025-11-26"), trust_code: "RAL", ga_total_beds_open: 101 },
        { date: d("2025-11-27"), trust_code: "RAL", ga_total_beds_open: 102 },
        // Outside the workbook's period: ignored.
        { date: d("2025-11-28"), trust_code: "RAL", ga_total_beds_open: 999 },
      ],
    ],
    ["illness_daily/season=2025-26.parquet", [{ date: d("2025-11-24"), trust_code: "RAL", flu_ga_beds_occupied: 7 }]],
    [
      "england_daily/season=2025-26.parquet",
      [
        { date: d("2025-11-24"), aggregate: "all_acute_trusts", ga_total_beds_open: 150 },
        { date: d("2025-11-24"), aggregate: "type_1_acute_trusts", ga_total_beds_open: 140 },
      ],
    ],
    [
      "region_daily/season=2025-26.parquet",
      [
        { date: d("2025-11-24"), region: "London", ga_total_beds_open: 100 },
        { date: d("2025-11-24"), region: "South West", ga_total_beds_open: 50 },
      ],
    ],
  ]);

  it("gives one row per day of the period, start and end included, with gaps as empty rows", () => {
    const rows = rowsFor("RAL", season, tables);
    expect(rows.map((r) => isoDate(r.date))).toEqual(["2025-11-24", "2025-11-25", "2025-11-26", "2025-11-27"]);
    expect(rows.map((r) => r.ga_total_beds_open ?? null)).toEqual([100, null, 101, 102]);
  });

  it("joins a trust's beds and illness rows for the same day", () => {
    const [first] = rowsFor("RAL", season, tables);
    expect(first).toMatchObject({ ga_total_beds_open: 100, flu_ga_beds_occupied: 7 });
  });

  it("uses the all-acute-trusts aggregate for England, and one region's rows for a region", () => {
    expect(rowsFor(ENGLAND, season, tables)[0]?.ga_total_beds_open).toBe(150);
    expect(rowsFor(regionPlace("South West"), season, tables)[0]?.ga_total_beds_open).toBe(50);
  });

  it("gives empty rows when a file isn't loaded", () => {
    const rows = rowsFor("RAL", season, new Map());
    expect(rows).toHaveLength(4);
    expect(rows.every((r) => r.ga_total_beds_open === undefined)).toBe(true);
  });
});

describe("places", () => {
  const trust = (trust_code: string, trust_name: string, region: string | null, last_season: string): TrustsRow => ({
    trust_code, trust_name, region, last_season,
    first_season: "2023-24", seasons: "", successor_code: null, merged_on: null,
  });
  const trusts = [
    trust("RH5", "Somerset NHS Foundation Trust", "South West", "2025-26"),
    trust("RAP", "North Middlesex University Hospital NHS Trust", "London", "2024-25"),
    trust("RAL", "Royal Free London NHS Foundation Trust", "London", "2025-26"),
    trust("RKE", "Whittington Health NHS Trust", "London", "2025-26"),
    trust("XXX", "No region", null, "2025-26"),
  ];

  it("offers England, the regions, then the current season's trusts by region and name", () => {
    expect(placeOptions(trusts, "2025-26")).toEqual([
      { id: "ENG", label: "England (all acute trusts)", group: "England and regions" },
      { id: "R:London", label: "London (region)", group: "England and regions" },
      { id: "R:South West", label: "South West (region)", group: "England and regions" },
      { id: "RAL", label: "Royal Free London NHS Foundation Trust (RAL)", group: "London trusts" },
      { id: "RKE", label: "Whittington Health NHS Trust (RKE)", group: "London trusts" },
      { id: "RH5", label: "Somerset NHS Foundation Trust (RH5)", group: "South West trusts" },
    ]);
  });

  it("names places, falling back to the code for an unknown trust", () => {
    expect(placeName(ENGLAND, trusts)).toBe("England");
    expect(placeName("R:London", trusts)).toBe("London");
    expect(placeName("RAL", trusts)).toBe("Royal Free London NHS Foundation Trust");
    expect(placeName("ZZZ", trusts)).toBe("ZZZ");
  });

  it("phrases places for sentences", () => {
    expect(placeIn(ENGLAND, trusts)).toBe("in England");
    expect(placeIn("R:London", trusts)).toBe("in the London region");
    expect(placeIn("RH5", trusts)).toBe("at Somerset NHS Foundation Trust");
  });
});
