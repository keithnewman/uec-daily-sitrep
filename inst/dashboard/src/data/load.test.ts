import { act, renderHook, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FIXTURE_GOLD } from "../test/app";
import { loadManifest, loadParquet, useAsync } from "./load";

afterEach(() => vi.unstubAllGlobals());

const parquet = () => {
  const b = readFileSync(`${FIXTURE_GOLD}trusts.parquet`);
  return new Response(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

describe("loadManifest()", () => {
  it("fetches data/manifest.json and puts the seasons in order", async () => {
    const fetch = vi.fn(async () =>
      new Response(JSON.stringify({ seasons: [{ season: "2025-26", year_end: 2026 }, { season: "2023-24", year_end: 2024 }] })),
    );
    vi.stubGlobal("fetch", fetch);
    const m = await loadManifest();
    expect(fetch).toHaveBeenCalledWith("/data/manifest.json");
    expect(m.seasons.map((s) => s.season)).toEqual(["2023-24", "2025-26"]);
  });

  it("explains an HTTP error", async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    await expect(loadManifest()).rejects.toThrow("Could not load the data manifest (HTTP 503).");
  });
});

// The cache lives for the whole test file, so each test uses its own path.
describe("loadParquet()", () => {
  it("decodes a file into row objects", async () => {
    vi.stubGlobal("fetch", async () => parquet());
    const rows = await loadParquet<{ trust_code: string }>("a/trusts.parquet");
    expect(rows.map((r) => r.trust_code)).toEqual(["RAL", "RAP", "RH5"]);
  });

  it("fetches each file once, however many callers ask for it", async () => {
    const fetch = vi.fn(async () => parquet());
    vi.stubGlobal("fetch", fetch);
    const [a, b] = await Promise.all([loadParquet("b/trusts.parquet"), loadParquet("b/trusts.parquet")]);
    await loadParquet("b/trusts.parquet");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });

  it("forgets a failed fetch, so the next request tries again", async () => {
    const fetch = vi.fn(async () => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    await expect(loadParquet("c/trusts.parquet")).rejects.toThrow("Could not load c/trusts.parquet (HTTP 404).");
    fetch.mockImplementation(async () => parquet());
    await expect(loadParquet("c/trusts.parquet")).resolves.toHaveLength(3);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

function deferred<T>() {
  let resolve!: (v: T) => void, reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

describe("useAsync()", () => {
  it("reports loading, then the result", async () => {
    const d = deferred<string>();
    const { result } = renderHook(() => useAsync(() => d.promise, "k"));
    expect(result.current).toEqual({ loading: true });
    await act(async () => d.resolve("done"));
    expect(result.current).toEqual({ data: "done", loading: false });
  });

  it("ignores a result that arrives after the key has changed", async () => {
    const first = deferred<string>(), second = deferred<string>();
    const { result, rerender } = renderHook(({ p, k }) => useAsync(() => p, k), {
      initialProps: { p: first.promise, k: "first" },
    });
    rerender({ p: second.promise, k: "second" });
    await act(async () => second.resolve("second"));
    await act(async () => first.resolve("first"));
    expect(result.current.data).toBe("second");
  });

  it("keeps the old data while the new key loads, so the page doesn't flash empty", async () => {
    const first = deferred<string>(), second = deferred<string>();
    const { result, rerender } = renderHook(({ p, k }) => useAsync(() => p, k), {
      initialProps: { p: first.promise, k: "first" },
    });
    await act(async () => first.resolve("first"));
    rerender({ p: second.promise, k: "second" });
    expect(result.current).toEqual({ data: "first", loading: true });
  });

  it("turns any rejection into an Error", async () => {
    const { result } = renderHook(() => useAsync(() => Promise.reject("nope"), "k"));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeInstanceOf(Error);
    expect(result.current.error?.message).toBe("nope");
  });
});
