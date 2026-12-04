// @vitest-environment node
// Checks that the synthetic gold fixture still matches the gold schema. If this
// fails after a change to inst/extdata/gold_schema.csv or metric_lookup.csv,
// regenerate the fixture: `npm run fixture` (needs R and the package's dependencies).
import { parquetMetadata } from "hyparquet";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Manifest } from "./data/load";
import { TABLE_COLUMNS } from "./data/schema.gen";
import { FIXTURE_GOLD } from "./test/app";

const manifest = JSON.parse(readFileSync(`${FIXTURE_GOLD}manifest.json`, "utf8")) as Manifest;
const files = [
  ...manifest.seasons.flatMap((s) => Object.entries(s.files)),
  ...Object.entries(manifest.tables),
].map(([table, f]) => ({ table, ...f }));

describe("the gold test fixture", () => {
  it("has every table, for every season", () => {
    const perSeason = Object.keys(TABLE_COLUMNS).filter((t) => !["trusts", "dictionary", "tables", "validation", "validation_issues"].includes(t));
    for (const s of manifest.seasons) expect(Object.keys(s.files).sort()).toEqual([...perSeason].sort());
    expect(Object.keys(manifest.tables).sort()).toEqual(["dictionary", "tables", "trusts", "validation", "validation_issues"]);
  });

  it.each(files)("$path has the gold schema's columns", ({ table, path }) => {
    const b = readFileSync(`${FIXTURE_GOLD}${path}`);
    const meta = parquetMetadata(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    expect(meta.schema.slice(1).map((e) => e.name)).toEqual(TABLE_COLUMNS[table]);
  });

  it.each(files)("$path matches its manifest entry", ({ path, md5 }) => {
    expect(createHash("md5").update(readFileSync(`${FIXTURE_GOLD}${path}`)).digest("hex")).toBe(md5);
  });
});
