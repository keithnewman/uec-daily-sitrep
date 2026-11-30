import { describe, expect, it } from "vitest";
import { areaSlots, MAX_LINES } from "./areas";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `T${i + 1}`);
const slots = (pool: string[], charted: string[]) => {
  const s = areaSlots(pool, charted);
  return s && Object.fromEntries(s);
};

describe("areaSlots()", () => {
  it("keeps an area's colour when others are unticked, while the list fits the palette", () => {
    const regions = ids(7);
    expect(slots(regions, regions)).toEqual({ T1: 0, T2: 1, T3: 2, T4: 3, T5: 4, T6: 5, T7: 6 });
    expect(slots(regions, ["T2", "T6"])).toEqual({ T2: 1, T6: 5 });
  });

  it("colours by place among those charted when the list is longer than the palette", () => {
    const trusts = ids(20);
    expect(slots(trusts, ["T3", "T12", "T19"])).toEqual({ T3: 0, T12: 1, T19: 2 });
    const eight = trusts.slice(10, 18);
    expect(Object.values(slots(trusts, eight) ?? {})).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it("draws no more than MAX_LINES areas", () => {
    expect(MAX_LINES).toBe(8);
    expect(slots(ids(20), ids(9))).toBeNull();
    expect(slots(ids(9), ids(9))).toBeNull();
    expect(slots(ids(8), [])).toEqual({});
  });
});
