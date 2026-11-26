// Renders the whole app against the synthetic gold fixture in test-fixtures/gold/
// (written by test-fixtures/make-gold.R), so these run in CI. The figures follow
// the formulas in make-gold.R. On the current season's last day, 14 Dec 2025:
// England has 1,560 of 1,640 G&A beds occupied (RAL 880 of 920, RH5 680 of 720);
// a week earlier 1,532; a year earlier (14 Dec 2024) 1,904 of 2,030.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_KEY } from "./state/theme";
import { axeViolations, FIXTURE_GOLD, liveText, renderApp, stubGoldFetch, stubResizeObserver } from "./test/app";

const T = { timeout: 10000 };

beforeEach(() => {
  stubResizeObserver();
  stubGoldFetch(FIXTURE_GOLD);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  document.documentElement.removeAttribute("data-theme");
  localStorage.clear();
});

/** Renders the app and waits for the headline figures. */
async function ready(search = "") {
  const r = renderApp(search);
  await waitFor(() => expect(r.container.querySelectorAll(".tile")).toHaveLength(4), T);
  return r;
}
/** The Area picker's options (not the Measure menu's native ones). */
const areaOptions = () => screen.queryAllByRole("option").filter((o) => o.closest('[role="listbox"]')).map((o) => o.textContent);
const tile = (container: HTMLElement, i: number) => container.querySelectorAll(".tile")[i] as HTMLElement;

describe("the England overview", () => {
  it("shows the latest figures with week and year changes, and passes axe", async () => {
    const { container } = await ready();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("England overview");
    expect(document.title).toBe("Overview - UEC Daily SitRep Explorer");
    const occ = tile(container, 0);
    expect(occ.querySelector(".big")?.textContent).toBe("95.1%");
    expect(occ.querySelector(".sub-v")?.textContent).toBe("1,560 of 1,640 beds");
    expect(occ.textContent).toContain("up 1.7 points on a week earlier");
    expect(occ.textContent).toContain("up 1.3 points on a year earlier");
    const flu = tile(container, 1);
    expect(flu.querySelector(".big")?.textContent).toBe("62");
    expect(flu.textContent).toContain("up 12 on a week earlier");
    expect(flu.textContent).toContain("down 16 on a year earlier");
    const hint = container.querySelector(".figures-hint")?.textContent;
    expect(hint).toContain("Latest figures: Sun 14 Dec 2025.");
    expect(hint).toContain("A week earlier: Sun 7 Dec 2025.");
    expect(hint).toContain("A year earlier: Sat 14 Dec 2024 (same date).");
    expect(container.querySelector(".summary")?.textContent).toMatch(
      /^On 14 Dec 2025, 95\.1% of open general and acute beds were occupied in England, up 1\.7 points on a week earlier\. That is 1,560 occupied beds out of 1,640 open\./,
    );
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows this season and last season by default, with the older season off", async () => {
    await ready();
    const pressed = (name: string) => screen.getAllByRole("button", { name }).map((b) => b.getAttribute("aria-pressed"));
    // Both legends (main chart and small multiples) carry the same toggles.
    expect(pressed("2024-25")).toEqual(["true", "true"]);
    expect(pressed("2023-24")).toEqual(["false", "false"]);
  });

  it("toggles seasons from the legend, records them in the URL and announces them", async () => {
    await ready();
    fireEvent.click(screen.getAllByRole("button", { name: "2023-24" })[0] as HTMLElement);
    await waitFor(() => expect(window.location.search).toContain("seasons=2025-26%2C2024-25%2C2023-24"));
    await waitFor(() => expect(liveText()).toBe("2023-24 shown. Showing 3 seasons."));
    expect(screen.getAllByRole("button", { name: "2023-24" })[1]?.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getAllByRole("button", { name: "2024-25" })[1] as HTMLElement);
    await waitFor(() => expect(liveText()).toBe("2024-25 hidden. Showing 2 seasons."));
    expect(window.location.search).toContain("seasons=2025-26%2C2023-24");
  });

  it("restores the seasons shown from the URL", async () => {
    await ready("?view=overview&seasons=2025-26");
    expect(screen.getAllByRole("button", { name: "2024-25" })[0]?.getAttribute("aria-pressed")).toBe("false");
    // Last season is still loaded for the year-earlier comparison.
    expect(tile(document.body, 0).textContent).toContain("on a year earlier");
  });

  it("changes the measure from the menu", async () => {
    const { container } = await ready();
    fireEvent.change(screen.getByLabelText("Measure"), { target: { value: "flu" } });
    await waitFor(() => expect(window.location.search).toContain("measure=flu"));
    expect(screen.getByRole("heading", { level: 3, name: /^Beds occupied by lab-confirmed flu, England/ })).toBeTruthy();
    // The main chart's measure is left out of the small multiples.
    const small = [...container.querySelectorAll(".small-multiples h4")].map((h) => h.textContent);
    expect(small.some((t) => t?.includes("flu"))).toBe(false);
    await waitFor(() => expect(liveText()).toBe("Showing Beds occupied by lab-confirmed flu for England."));
  });
});

describe("settings", () => {
  it("lines previous seasons up by day of the week", async () => {
    const { container } = await ready();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Line up previous seasons by day of the week" }));
    await waitFor(() => expect(window.location.search).toContain("align=1"));
    // 364 days before Sun 14 Dec 2025 is Sun 15 Dec 2024.
    expect(container.querySelector(".figures-hint")?.textContent).toContain("A year earlier: Sun 15 Dec 2024 (same day of the week).");
    expect(container.textContent).toContain("Previous seasons are lined up by day of the week");
    await waitFor(() => expect(liveText()).toBe("Previous seasons lined up by day of the week."));
  });

  it("part-ticks 'Show all previous seasons' when only some are shown, and shows all", async () => {
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const all = screen.getByRole("checkbox", { name: "Show all previous seasons" }) as HTMLInputElement;
    expect(all.indeterminate).toBe(true);
    expect(all.checked).toBe(false);
    fireEvent.click(all);
    await waitFor(() => expect(window.location.search).toContain("seasons=2025-26%2C2024-25%2C2023-24"));
    expect(all.checked).toBe(true);
    expect(all.indeterminate).toBe(false);
    fireEvent.click(all);
    await waitFor(() => expect(window.location.search).toMatch(/seasons=2025-26$/));
    await waitFor(() => expect(liveText()).toBe("Previous seasons hidden."));
  });

  it("passes axe with the Settings panel open", async () => {
    const { container } = await ready();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByRole("button", { name: "Settings" }).getAttribute("aria-expanded")).toBe("true");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("switches theme, saves the choice and announces it", async () => {
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Theme: System" }));
    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(screen.getByRole("button", { name: "Theme: Dark" })).toBeTruthy();
    await waitFor(() => expect(liveText()).toBe("Dark theme on."));
  });
});

describe("areas", () => {
  it("shows a trust, with its merger, its gaps and axe passing", async () => {
    const { container } = await ready("?view=overview&place=RAL");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Royal Free London NHS Foundation Trust RAL");
    expect(tile(container, 0).querySelector(".big")?.textContent).toBe("95.7%");
    expect(container.textContent).toContain(
      "North Middlesex University Hospital NHS Trust (RAP) merged into this trust on 1 Jan 2025.",
    );
    expect(container.textContent).toContain("Days this trust didn't report show as gaps in the line, not zeros.");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows a missing day in a trust's table as a gap, not a zero", async () => {
    await ready("?view=overview&place=RAL");
    const main = screen.getAllByRole("button", { name: "Show as table" })[0] as HTMLElement;
    fireEvent.click(main);
    const table = screen.getByRole("table");
    const row = within(table).getByRole("rowheader", { name: "10 Dec" }).closest("tr") as HTMLElement;
    expect(row.querySelectorAll("td")[0]?.textContent).toBe("–");
  });

  it("says when a trust reports nothing for a measure", async () => {
    const { container } = await ready("?view=overview&place=RH5");
    expect(container.textContent).toContain("No figures were reported for this measure at Somerset NHS Foundation Trust in 2025-26.");
  });

  it("shows a region as the sum of its trusts", async () => {
    const { container } = await ready("?view=overview&place=R%3ALondon");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("London overview");
    // Only RAL in 2025-26; RAL and RAP a year earlier (1,236 of 1,320, 93.6%).
    expect(tile(container, 0).querySelector(".big")?.textContent).toBe("95.7%");
    expect(tile(container, 0).textContent).toContain("up 2.0 points on a year earlier");
  });

  it("offers only the current season's trusts, and picks one by typing", async () => {
    await ready();
    const input = screen.getByRole("combobox", { name: "Area" }) as HTMLInputElement;
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "Middlesex" } });
    expect(areaOptions()).toEqual([]);
    fireEvent.change(input, { target: { value: "Somerset" } });
    expect(areaOptions()).toEqual(["Somerset NHS Foundation Trust (RH5)"]);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(window.location.search).toContain("place=RH5"));
    await screen.findByRole("heading", { level: 2, name: /Somerset/ }, T);
    await waitFor(() => expect(liveText()).toBe("Showing G&A bed occupancy for Somerset NHS Foundation Trust."));
  });

  it("falls back to England for an unknown area in the URL", async () => {
    await ready("?view=overview&place=ZZZ");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("England overview");
  });
});

describe("chart blocks", () => {
  it("passes axe with a table and a definition open", async () => {
    const { container } = await ready();
    fireEvent.click(screen.getAllByRole("button", { name: "Show as table" })[0] as HTMLElement);
    fireEvent.click(screen.getAllByRole("button", { name: "About G&A bed occupancy" })[0] as HTMLElement);
    await waitFor(() => expect(container.querySelector(".tt-bubble")).not.toBeNull());
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("navigation", () => {
  it("moves between views with the nav, and Back returns", async () => {
    await ready();
    fireEvent.click(screen.getByRole("link", { name: "About" }));
    await screen.findByRole("heading", { level: 2, name: "About the data" });
    expect(window.location.search).toBe("?view=about");
    expect(document.title).toBe("About the data - UEC Daily SitRep Explorer");
    expect(screen.getByRole("link", { name: "About" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Overview" }).getAttribute("aria-current")).toBeNull();
    act(() => window.history.back());
    await screen.findByRole("heading", { level: 2, name: "England overview" }, T);
  });

  it("renders a stub view and passes axe", async () => {
    const { container } = renderApp("?view=illness");
    await screen.findByRole("heading", { level: 2, name: "Illness" }, T);
    expect(document.title).toBe("Illness - UEC Daily SitRep Explorer");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("offers only the Overview's measures in its menu", async () => {
    await ready("?view=overview&measure=closures");
    const menu = screen.getByLabelText("Measure") as HTMLSelectElement;
    expect(menu.value).toBe("occupancy");
    expect([...menu.options].map((o) => o.value)).not.toContain("closures");
  });
});

describe("the A&E view", () => {
  async function ae(search = "") {
    const r = renderApp(`?view=ae${search}`);
    await screen.findByRole("heading", { level: 3, name: /A&E closures, / }, T);
    return r;
  }
  const rowsOf = (name: string) =>
    within(screen.getByRole("table", { name })).getAllByRole("row").slice(1).map((r) => r.textContent);

  it("puts this season's closure first, lists every season's, and passes axe", async () => {
    const { container } = await ae();
    expect(document.title).toBe("A&E closures and diverts - UEC Daily SitRep Explorer");
    expect(container.querySelector(".closures-now")?.textContent).toBe(
      "⚠ 1 A&E closure reported in England in 2025-26. The latest was on 2 Dec 2025.",
    );
    expect(container.querySelector(".closures")?.className).toContain("has-closures");
    // 2023-24 is switched off in the legend, but its closure is still listed.
    expect(rowsOf("Every closure since 2023-24")).toEqual([
      "2 Dec 2025Somerset NHS Foundation Trust (RH5)South West12025-26",
      "5 Dec 2023Royal Free London NHS Foundation Trust (RAL)London12023-24",
    ]);
    expect(container.textContent).toContain("5 A&E diverts were reported in England in 2025-26, up to 14 Dec 2025.");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("says when an area has had no closure this season, and when the last one was", async () => {
    const { container } = await ae("&place=R%3ALondon");
    expect(container.querySelector(".closures-now")?.textContent).toBe(
      "No A&E closures reported in the London region in 2025-26, up to 14 Dec 2025.",
    );
    expect(container.textContent).toContain("The most recent closure was on 5 Dec 2023.");
    expect(container.querySelector(".closures")?.className).not.toContain("has-closures");
  });

  it("lists the diverts behind a button", async () => {
    await ae("&place=RAL");
    fireEvent.click(screen.getByRole("button", { name: "List the diverts" }));
    // Every fourth day, in this season and last, less the day RAL didn't report.
    const rows = rowsOf("Diverts by trust and day");
    expect(rows[0]).toBe("14 Dec 2025Royal Free London NHS Foundation Trust (RAL)London12025-26");
    expect(rows.some((r) => r?.startsWith("10 Dec 2025"))).toBe(false);
  });
});

describe("a chart of nothing but zeros", () => {
  it("has a whole-number scale starting at zero", async () => {
    const { container } = renderApp("?view=ae&place=RH5");
    await screen.findByRole("heading", { level: 3, name: /A&E diverts a day/ }, T);
    await waitFor(() => expect(container.querySelector('[aria-label="y-axis tick label"]')).not.toBeNull(), T);
    const ticks = [...container.querySelectorAll('[aria-label="y-axis tick label"] text')].map((t) => t.textContent);
    expect(ticks).toEqual(["0", "1"]);
  });
});

describe("the Beds view", () => {
  it("shows 7, 14 and 21 day stays and unoccupied RSV beds side by side, and passes axe", async () => {
    const { container } = renderApp("?view=beds");
    await screen.findByRole("heading", { level: 2, name: "Beds: England" }, T);
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(5), T);
    expect([...container.querySelectorAll(".sm h4")].map((h) => h.textContent)).toEqual([
      "Patients in hospital 7+ days",
      "Patients in hospital 14+ days",
      "Patients in hospital 21+ days",
      "Paediatric beds closed: RSV",
      "Unoccupied paediatric beds closed: RSV",
    ]);
    const summaries = [...container.querySelectorAll(".sm-sum")].map((p) => p.textContent);
    expect(summaries[0]).toContain("640 beds were occupied by patients with a length of stay of 7 days or more");
    expect(summaries[1]).toContain("440 beds");
    expect(summaries[2]).toContain("240 beds");
    expect(screen.getAllByRole("button", { name: "Download CSV" })).toHaveLength(5);
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("data-quality warnings", () => {
  const box = (c: HTMLElement) => c.querySelector(".warning");

  it("appears only while a failing figure is on the page", async () => {
    const { container } = await ready();
    expect(box(container)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "2023-24" })[0] as HTMLElement);
    await waitFor(() => expect(box(container)).not.toBeNull(), T);
    expect(box(container)?.textContent).toContain(
      "Somerset NHS Foundation Trust (RH5), 1 Dec 2023: 705 general and acute beds were reported occupied, but only 700 open.",
    );
    expect(box(container)?.textContent).toContain("Used in: G&A bed occupancy.");
    expect(screen.getByText(/1 figure shown on this page failed a check/)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each([
    ["the trust itself", "&place=RH5", true],
    ["its region", "&place=R%3ASouth+West", true],
    ["another trust", "&place=RAL", false],
    ["another region", "&place=R%3ALondon", false],
  ])("follows the area: %s", async (_, place, shown) => {
    const { container } = await ready(`?view=overview&seasons=2025-26,2023-24${place}`);
    expect(box(container) !== null).toBe(shown);
  });

  it("is left off a page that doesn't use the figure", async () => {
    const { container } = renderApp("?view=beds&seasons=2025-26,2023-24");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(5), T);
    expect(box(container)).toBeNull();
  });
});

describe("edge cases", () => {
  it("renders a season with a single day of data, leaving out every comparison", async () => {
    stubGoldFetch(FIXTURE_GOLD, (m) => {
      const cur = m.seasons[m.seasons.length - 1]!;
      cur.period_end = cur.period_start;
    });
    const { container } = await ready();
    // Day 0: RAL 840 of 920, RH5 640 of 720.
    expect(tile(container, 0).querySelector(".big")?.textContent).toBe("90.2%");
    expect(container.querySelectorAll(".tile .delta")).toHaveLength(0);
    const hint = container.querySelector(".figures-hint")?.textContent;
    expect(hint).not.toContain("A week earlier");
    expect(hint).not.toContain("A year earlier");
    expect(container.querySelector(".summary")?.textContent).toContain("This season's peak was 90.2% on 24 Nov 2025.");
  });

  it("leaves out week-earlier changes in a season's first week, but keeps year-earlier ones", async () => {
    stubGoldFetch(FIXTURE_GOLD, (m) => {
      m.seasons[m.seasons.length - 1]!.period_end = "2025-11-27";
    });
    const { container } = await ready();
    expect(container.querySelectorAll(".tile .delta:not(.delta-year)")).toHaveLength(0);
    expect(container.querySelectorAll(".tile .delta-year").length).toBeGreaterThan(0);
    const hint = container.querySelector(".figures-hint")?.textContent;
    expect(hint).not.toContain("A week earlier");
    expect(hint).toContain("A year earlier: Wed 27 Nov 2024");
  });

  it("explains when the manifest can't be loaded", async () => {
    stubGoldFetch("/no/such/dir/");
    renderApp();
    const alert = await screen.findByRole("alert", {}, T);
    expect(alert.textContent).toContain("Could not load the data manifest (HTTP 404).");
  });

  it("explains when a season's file can't be loaded", async () => {
    stubGoldFetch(FIXTURE_GOLD, (m) => {
      m.seasons[m.seasons.length - 1]!.files.england_daily!.path = "england_daily/season=missing.parquet";
    });
    renderApp();
    const alert = await screen.findByRole("alert", {}, T);
    expect(alert.textContent).toContain("Could not load england_daily/season=missing.parquet (HTTP 404).");
    // The filter bar stays, so another area can still be picked.
    expect(screen.getByRole("combobox", { name: "Area" })).toBeTruthy();
  });
});
