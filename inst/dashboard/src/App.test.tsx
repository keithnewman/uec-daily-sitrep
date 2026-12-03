// Renders the whole app against the real gold files in pipeline-data/gold/ and
// runs axe-core on it. Skipped when there are no gold files (run the pipeline),
// unless REQUIRE_GOLD is set, as in the pipeline workflow, where a missing file
// is an error. App.fixture.test.tsx covers the same ground with synthetic data.
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { existsSync, readFileSync } from "node:fs";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, REAL_GOLD, renderApp, stubGoldFetch, stubResizeObserver } from "./test/app";

const haveGold = existsSync(`${REAL_GOLD}manifest.json`);
if (!haveGold && process.env.REQUIRE_GOLD) throw new Error(`REQUIRE_GOLD is set, but there is no ${REAL_GOLD}manifest.json.`);

// The seasons, newest first: the current one, the one shown beside it by default, and the
// one before that (hidden by default). Read from the manifest, so the tests don't need
// changing when a new season starts.
const [current, previous, older] = haveGold
  ? (JSON.parse(readFileSync(`${REAL_GOLD}manifest.json`, "utf8")) as { seasons: { season: string }[] }).seasons
      .map((s) => s.season)
      .reverse()
  : [];

beforeAll(() => {
  stubResizeObserver();
  stubGoldFetch(REAL_GOLD);
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
});

describe.skipIf(!haveGold)("the app with real gold data", () => {
  it("shows the England overview with headline figures, and passes axe", async () => {
    const { container } = renderApp();
    await screen.findByRole("heading", { level: 2, name: /England overview/ }, { timeout: 10000 });
    await waitFor(() => expect(container.querySelectorAll(".tile")).toHaveLength(4), { timeout: 10000 });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("UEC Daily SitRep Explorer");
    expect(container.querySelector(".tile .big")?.textContent).toMatch(/%$/);
    // Both legends (main chart and small multiples) carry the same toggles.
    expect(screen.getAllByRole("button", { name: previous }).map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
    expect(screen.getAllByRole("button", { name: older })[0]?.getAttribute("aria-pressed")).toBe("false");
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
    const [btn] = await screen.findAllByRole("button", { name: older }, { timeout: 10000 });
    fireEvent.click(btn as HTMLElement);
    await waitFor(() => expect(window.location.search).toContain(`seasons=${[current, previous, older].join("%2C")}`));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: older })[0]?.getAttribute("aria-pressed")).toBe("true"),
    );
  });

  it("renders the About view and passes axe", async () => {
    const { container } = renderApp("?view=about");
    await screen.findByRole("heading", { level: 2, name: "About the data" }, { timeout: 10000 });
    expect(document.title).toBe("About the data - UEC Daily SitRep Explorer");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows the A&E view, with the closures it has had, and passes axe", async () => {
    const { container } = renderApp("?view=ae");
    await screen.findByRole("heading", { level: 3, name: /A&E closures, England/ }, { timeout: 10000 });
    expect(container.querySelector(".closures-now")?.textContent).toMatch(/A&E closure/);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows the Beds view and passes axe", async () => {
    const { container } = renderApp("?view=beds");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(4), { timeout: 10000 });
    expect(container.querySelectorAll(".comp")).toHaveLength(2);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows the Illness view and passes axe", async () => {
    const { container } = renderApp("?view=illness");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(8), { timeout: 10000 });
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows the Staff view and passes axe", async () => {
    const { container } = renderApp("?view=staff");
    await waitFor(() => expect(container.querySelectorAll(".chart, figure, table").length).toBeGreaterThan(0), { timeout: 10000 });
    expect(await axeViolations(container)).toEqual([]);
  });

  it("compares the seven regions, and passes axe", async () => {
    const { container } = renderApp("?view=regions");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(7), { timeout: 10000 });
    expect(screen.getAllByRole("row")).toHaveLength(8);
    expect(await axeViolations(container)).toEqual([]);
  });
});
