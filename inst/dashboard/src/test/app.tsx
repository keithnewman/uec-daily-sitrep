// Helpers for tests that render the whole app against a gold directory: the
// synthetic fixture in test-fixtures/gold/, or the pipeline's real output.
import { render } from "@testing-library/react";
import axe from "axe-core";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { vi } from "vitest";
import { App } from "../App";
import type { Manifest } from "../data/load";
import { LiveRegionProvider } from "../state/live";

// Vitest runs from inst/dashboard/.
export const FIXTURE_GOLD = `${resolve(process.cwd(), "test-fixtures/gold")}/`;
export const REAL_GOLD = `${resolve(process.cwd(), "../../pipeline-data/gold")}/`;

/** jsdom has no layout, so no ResizeObserver; charts keep their default width. */
export function stubResizeObserver() {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
}

/**
 * Serves `dir` in place of the deployed data/ folder. `editManifest` changes
 * the manifest on its way to the app, to set up cases such as a season's first
 * day or a missing file without needing more fixture files.
 */
export function stubGoldFetch(dir: string, editManifest?: (m: Manifest) => void) {
  const fetch = vi.fn(async (url: string) => {
    const path = url.replace(/^.*?data\//, "");
    const file = `${dir}${path}`;
    if (!existsSync(file)) return new Response("", { status: 404 });
    const b = readFileSync(file);
    if (path === "manifest.json" && editManifest) {
      const m = JSON.parse(b.toString("utf8")) as Manifest;
      editManifest(m);
      return new Response(JSON.stringify(m));
    }
    return new Response(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

export function renderApp(search = "") {
  window.history.replaceState(null, "", `/${search}`);
  return render(
    <LiveRegionProvider>
      <App />
    </LiveRegionProvider>,
  );
}

/** WCAG 2.x A and AA violations, as "rule: selectors" strings. */
export async function axeViolations(root: Element) {
  const result = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom can't compute colours or layout; contrast is checked in ROADMAP.md
    // and by a browser run of axe.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

/** The text of the page's polite live region (the last one, from LiveRegionProvider). */
export const liveText = () => [...document.querySelectorAll('[aria-live="polite"][role="status"]')].pop()?.textContent ?? "";
