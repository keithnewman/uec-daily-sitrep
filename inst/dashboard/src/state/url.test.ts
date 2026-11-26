import { describe, expect, it } from "vitest";
import { readUrl, toSearch } from "./url";

describe("URL state", () => {
  it("defaults to the England overview of occupancy", () => {
    expect(readUrl("")).toEqual({ view: "overview", place: "ENG", measure: "occupancy", seasons: null, align: false });
  });

  it("ignores unknown views and measures", () => {
    const s = readUrl("?view=nope&measure=nope");
    expect(s.view).toBe("overview");
    expect(s.measure).toBe("occupancy");
  });

  it("round-trips, leaving defaults out of the URL", () => {
    const search = "?view=overview&place=RH8&measure=flu&seasons=2025-26%2C2023-24&align=1";
    const s = readUrl(search);
    expect(s).toEqual({ view: "overview", place: "RH8", measure: "flu", seasons: ["2025-26", "2023-24"], align: true });
    expect(toSearch(s)).toBe(search);
    expect(toSearch(readUrl(""))).toBe("?view=overview");
  });
});
