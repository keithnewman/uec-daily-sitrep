// Renders the whole app against the real gold files in pipeline-data/gold/ and
// runs axe-core on it. Skipped when there are no gold files (run the pipeline).
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { LiveRegionProvider } from "./state/live";

// Vitest runs from inst/dashboard/.
const gold = `${resolve(process.cwd(), "../../pipeline-data/gold")}/`;
const haveGold = existsSync(`${gold}manifest.json`);

beforeAll(() => {
  // jsdom has no layout, so no ResizeObserver; charts get a fixed width.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("fetch", async (url: string) => {
    const path = url.replace(/^.*?data\//, "");
    const file = `${gold}${path}`;
    if (!existsSync(file)) return new Response("", { status: 404 });
    const b = readFileSync(file);
    return new Response(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
  });
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

const renderApp = (search = "") => {
  window.history.replaceState(null, "", `/${search}`);
  return render(
    <LiveRegionProvider>
      <App />
    </LiveRegionProvider>,
  );
};

async function axeViolations(root: Element) {
  const result = await axe.run(root, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom can't compute colours or layout; contrast is checked in ROADMAP.md
    // and by a browser run of axe.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

describe.skipIf(!haveGold)("the app with real gold data", () => {
  it("shows the England overview with headline figures, and passes axe", async () => {
    const { container } = renderApp();
    await screen.findByRole("heading", { level: 2, name: /England overview/ }, { timeout: 10000 });
    await waitFor(() => expect(container.querySelectorAll(".tile")).toHaveLength(4), { timeout: 10000 });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("UEC Daily SitRep Explorer");
    expect(container.querySelector(".tile .big")?.textContent).toMatch(/%$/);
    // Both legends (main chart and small multiples) carry the same toggles.
    expect(screen.getAllByRole("button", { name: "2024-25" }).map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
    expect(screen.getAllByRole("button", { name: "2023-24" })[0]?.getAttribute("aria-pressed")).toBe("false");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows a trust, with its merger noted", async () => {
    const { container } = renderApp("?view=overview&place=RH8");
    await screen.findByRole("heading", { level: 2, name: /Royal Devon/ }, { timeout: 10000 });
    await waitFor(() => expect(container.textContent).toContain("merged into this trust on 1 Apr 2022"), { timeout: 10000 });
    expect(container.textContent).toContain("Days this trust didn't report show as gaps");
  });

  it("toggles a season from the legend and records it in the URL", async () => {
    renderApp();
    const [btn] = await screen.findAllByRole("button", { name: "2023-24" }, { timeout: 10000 });
    fireEvent.click(btn as HTMLElement);
    await waitFor(() => expect(window.location.search).toContain("seasons=2025-26%2C2024-25%2C2023-24"));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "2023-24" })[0]?.getAttribute("aria-pressed")).toBe("true"),
    );
  });

  it("renders the About view and passes axe", async () => {
    const { container } = renderApp("?view=about");
    await screen.findByRole("heading", { level: 2, name: "About the data" }, { timeout: 10000 });
    expect(document.title).toBe("About the data - UEC Daily SitRep Explorer");
    expect(await axeViolations(container)).toEqual([]);
  });
});
