import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readUrl, toHref, useUrlState, viewHref } from "./url";

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("URL state", () => {
  it("defaults to the England overview of occupancy", () => {
    expect(readUrl("")).toEqual({
      view: "overview", place: "ENG", measure: "occupancy", seasons: null, align: true,
      beds: "ga", compare: "regions", areas: null, scale: "shared", season: null,
    });
  });

  it("ignores unknown views and measures", () => {
    const s = readUrl("?view=nope&measure=nope");
    expect(s.view).toBe("overview");
    expect(s.measure).toBe("occupancy");
  });

  it("round-trips, leaving defaults out of the URL", () => {
    const search = "?place=RH8&measure=flu&seasons=2025-26%2C2023-24&align=0";
    const s = readUrl(search);
    expect(s).toMatchObject({ view: "overview", place: "RH8", measure: "flu", seasons: ["2025-26", "2023-24"], align: false });
    expect(toHref(s)).toBe(`/${search}`);
    expect(toHref(readUrl(""))).toBe("/");
  });

  it("round-trips the Beds and Regions views' own settings", () => {
    const url = "regions/?measure=spare&compare=R%3ALondon&areas=RAL%2CRF4&scale=own";
    const s = readUrl(url);
    expect(s).toMatchObject({ view: "regions", compare: "R:London", areas: ["RAL", "RF4"], scale: "own" });
    expect(toHref(s)).toBe(`/${url}`);
    expect(readUrl("beds/?beds=cc")).toMatchObject({ view: "beds", beds: "cc" });
    expect(toHref(readUrl("beds/?beds=cc"))).toBe("/beds/?beds=cc");
    expect(toHref(readUrl("beds/"))).toBe("/beds/");
  });

  it("takes the view from the path, then from an old-style ?view=", () => {
    expect(readUrl("staff").view).toBe("staff");
    expect(readUrl("staff/?view=beds").view).toBe("staff");
    expect(readUrl("?view=beds&beds=cc")).toMatchObject({ view: "beds", beds: "cc" });
    expect(toHref(readUrl("?view=beds&beds=cc"))).toBe("/beds/?beds=cc");
    expect(toHref(readUrl("overview/?place=RAL"))).toBe("/?place=RAL");
    expect(readUrl("nope/?view=nope").view).toBe("overview");
    expect(readUrl({ pathname: "/about/", search: "" }).view).toBe("about");
    expect(viewHref("overview")).toBe("/");
    expect(viewHref("ae")).toBe("/ae/");
  });

  it("reads an empty areas list as none charted, and ignores unknown settings", () => {
    expect(readUrl("?areas=").areas).toEqual([]);
    expect(readUrl("?beds=nope").beds).toBe("ga");
    expect(readUrl("?compare=London").compare).toBe("regions");
    expect(readUrl("?scale=big").scale).toBe("shared");
    expect(readUrl("?season=2024-25").season).toBe("2024-25");
    expect(readUrl("?season=last").season).toBeNull();
  });

  it("drops empty seasons, and reads only align=0 as off, so old align=1 links still work", () => {
    expect(readUrl("?seasons=2025-26,,2024-25,").seasons).toEqual(["2025-26", "2024-25"]);
    expect(readUrl("?seasons=").seasons).toBeNull();
    expect(readUrl("?align=0").align).toBe(false);
    expect(readUrl("?align=1").align).toBe(true);
    expect(readUrl("?align=false").align).toBe(true);
    expect(toHref(readUrl("?align=1"))).toBe("/");
  });
});

describe("useUrlState()", () => {
  it("starts from the current URL", () => {
    window.history.replaceState(null, "", "/about/?place=RAL");
    const { result } = renderHook(() => useUrlState());
    expect(result.current[0]).toMatchObject({ view: "about", place: "RAL" });
    expect(window.location.pathname + window.location.search).toBe("/about/?place=RAL");
  });

  it("rewrites an old-style URL in the current form, keeping the fragment", () => {
    window.history.replaceState(null, "", "/?view=about&place=RAL#validation");
    const push = vi.spyOn(window.history, "pushState");
    const { result } = renderHook(() => useUrlState());
    expect(result.current[0]).toMatchObject({ view: "about", place: "RAL" });
    expect(window.location.pathname + window.location.search + window.location.hash).toBe("/about/?place=RAL#validation");
    expect(push).not.toHaveBeenCalled();
  });

  it("adds a history entry only when asked (view and place changes)", () => {
    const push = vi.spyOn(window.history, "pushState");
    const replace = vi.spyOn(window.history, "replaceState");
    const { result } = renderHook(() => useUrlState());
    act(() => result.current[1]({ measure: "flu" }));
    expect(replace).toHaveBeenLastCalledWith(null, "", "/?measure=flu");
    expect(push).not.toHaveBeenCalled();
    act(() => result.current[1]({ place: "RAL" }, true));
    expect(push).toHaveBeenLastCalledWith(null, "", "/?place=RAL&measure=flu");
    expect(result.current[0]).toMatchObject({ place: "RAL", measure: "flu" });
  });

  it("keeps both of two changes made in the same event", () => {
    const { result } = renderHook(() => useUrlState());
    act(() => {
      result.current[1]({ measure: "flu" });
      result.current[1]({ align: false });
    });
    expect(window.location.search).toBe("?measure=flu&align=0");
    expect(result.current[0]).toMatchObject({ measure: "flu", align: false });
  });

  it("follows Back and Forward", () => {
    const { result } = renderHook(() => useUrlState());
    act(() => {
      window.history.replaceState(null, "", "/beds/");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(result.current[0].view).toBe("beds");
    // A later update starts from the restored state, not the old one.
    act(() => result.current[1]({ align: false }));
    expect(window.location.pathname + window.location.search).toBe("/beds/?align=0");
  });

  it("still updates when the page may not change its history", () => {
    vi.spyOn(window.history, "replaceState").mockImplementation(() => {
      throw new DOMException("SecurityError");
    });
    const { result } = renderHook(() => useUrlState());
    act(() => result.current[1]({ measure: "rsv" }));
    expect(result.current[0].measure).toBe("rsv");
  });
});
