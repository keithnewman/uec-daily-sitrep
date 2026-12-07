// Renders the whole app against the synthetic gold fixture in test-fixtures/gold/
// (written by test-fixtures/make-gold.R), so these run in CI. The figures follow
// the formulas in make-gold.R. On the current season's last day, 14 Dec 2025:
// England has 1,560 of 1,640 G&A beds occupied (RAL 880 of 920, RH5 680 of 720);
// a week earlier 1,532; a year earlier (Sun 15 Dec 2024, the same day of the week) 1,910 of 2,030.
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
    expect(occ.textContent).toContain("up 1.0 points on a year earlier");
    const flu = tile(container, 1);
    expect(flu.querySelector(".big")?.textContent).toBe("62");
    expect(flu.textContent).toContain("up 12 on a week earlier");
    expect(flu.textContent).toContain("down 16 on a year earlier");
    const hint = container.querySelector(".figures-hint")?.textContent;
    expect(hint).toContain("Latest figures: Sun 14 Dec 2025 (week 50).");
    expect(hint).toContain("A week earlier: Sun 7 Dec 2025.");
    expect(hint).toContain("A year earlier: Sun 15 Dec 2024 (week 50, the same day of the week).");
    expect(container.querySelector(".summary")?.textContent).toMatch(
      /^On Sunday, 14 Dec 2025, 95\.1% of open general and acute beds were occupied in England, up 1\.7 points on a week earlier\. That is 1,560 occupied beds out of 1,640 open\./,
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
    await ready("?seasons=2025-26");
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
  it("lines previous seasons up by day of the week by default, and by date when switched off", async () => {
    const { container } = await ready();
    const yearHint = "A year earlier: Sun 15 Dec 2024 (week 50, the same day of the week).";
    expect(container.querySelector(".figures-hint")?.textContent).toContain(yearHint);
    expect(container.textContent).toContain("Previous seasons are lined up by day of the week");
    expect(window.location.search).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const box = screen.getByRole("checkbox", { name: "Line up previous seasons by day of the week" });
    expect((box as HTMLInputElement).checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() => expect(window.location.search).toContain("align=0"));
    // Year-earlier figures always use the same day of the week; only the charts change.
    expect(container.querySelector(".figures-hint")?.textContent).toContain(yearHint);
    expect(container.textContent).not.toContain("Previous seasons are lined up by day of the week");
    await waitFor(() => expect(liveText()).toBe("Previous seasons lined up by date."));
  });

  it("part-ticks 'Show all previous seasons' when only some are shown, and shows all", async () => {
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Settings" }));
    const all = screen.getByRole<HTMLInputElement>("checkbox", { name: "Show all previous seasons" });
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
    const { container } = await ready("?place=RAL");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Royal Free London NHS Foundation Trust RAL");
    expect(tile(container, 0).querySelector(".big")?.textContent).toBe("95.7%");
    expect(container.textContent).toContain(
      "North Middlesex University Hospital NHS Trust (RAP) merged into this trust on 1 Jan 2025.",
    );
    expect(container.textContent).toContain("Days this trust didn't report show as gaps in the line, not zeros.");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows a missing day in a trust's table as a gap, not a zero", async () => {
    // Seasons lined up by date, so the table has one row per day and month.
    await ready("?place=RAL&align=0");
    const main = screen.getAllByRole("button", { name: "Show as table" })[0] as HTMLElement;
    fireEvent.click(main);
    const table = screen.getByRole("table", { name: /^G&A bed occupancy, Royal Free/ });
    const row = within(table).getByRole("rowheader", { name: "10 Dec" }).closest("tr") as HTMLElement;
    expect(row.querySelectorAll("td")[0]?.textContent).toBe("–");
  });

  it("says when a trust reports nothing for a measure", async () => {
    const { container } = await ready("?place=RH5");
    expect(container.textContent).toContain("No figures were reported for this measure at Somerset NHS Foundation Trust in 2025-26.");
  });

  it("shows a region as the sum of its trusts", async () => {
    const { container } = await ready("?place=R%3ALondon");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("London overview");
    // Only RAL in 2025-26; RAL and RAP a year earlier (Sun 15 Dec 2024: 1,240 of 1,320, 93.9%).
    expect(tile(container, 0).querySelector(".big")?.textContent).toBe("95.7%");
    expect(tile(container, 0).textContent).toContain("up 1.7 points on a year earlier");
  });

  it("offers only the current season's trusts, and picks one by typing", async () => {
    await ready();
    const input = screen.getByRole<HTMLInputElement>("combobox", { name: "Area" });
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
    await ready("?place=ZZZ");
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
    expect(window.location.pathname + window.location.search).toBe("/about/");
    expect(document.title).toBe("About the data - UEC Daily SitRep Explorer");
    expect(screen.getByRole("link", { name: "About" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Overview" }).getAttribute("aria-current")).toBeNull();
    act(() => window.history.back());
    await screen.findByRole("heading", { level: 2, name: "England overview" }, T);
  });

  it("opens an old-style ?view= link, and moves it to the view's path", async () => {
    renderApp("?view=staff&place=RH5");
    await screen.findByRole("heading", { level: 2, name: /staff/i }, T);
    expect(window.location.pathname + window.location.search).toBe("/staff/?place=RH5");
  });

  it("offers only the Overview's measures in its menu", async () => {
    await ready("?measure=closures");
    const menu = screen.getByLabelText<HTMLSelectElement>("Measure");
    expect(menu.value).toBe("occupancy");
    expect([...menu.options].map((o) => o.value)).not.toContain("closures");
  });
});

describe("the A&E view", () => {
  async function ae(search = "") {
    const r = renderApp(`ae/${search}`);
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
    const { container } = await ae("?place=R%3ALondon");
    expect(container.querySelector(".closures-now")?.textContent).toBe(
      "No A&E closures reported in the London region in 2025-26, up to 14 Dec 2025.",
    );
    expect(container.textContent).toContain("The most recent closure was on 5 Dec 2023.");
    expect(container.querySelector(".closures")?.className).not.toContain("has-closures");
  });

  it("lists the diverts behind a button", async () => {
    await ae("?place=RAL");
    fireEvent.click(screen.getByRole("button", { name: "List the diverts" }));
    // Every fourth day, in this season and last, less the day RAL didn't report.
    const rows = rowsOf("Diverts by trust and day");
    expect(rows[0]).toBe("14 Dec 2025Royal Free London NHS Foundation Trust (RAL)London12025-26");
    expect(rows.some((r) => r?.startsWith("10 Dec 2025"))).toBe(false);
  });
});

describe("a chart of nothing but zeros", () => {
  it("has a whole-number scale starting at zero", async () => {
    const { container } = renderApp("ae/?place=RH5");
    await screen.findByRole("heading", { level: 3, name: /A&E diverts a day/ }, T);
    await waitFor(() => expect(container.querySelector('[aria-label="y-axis tick label"]')).not.toBeNull(), T);
    const ticks = [...container.querySelectorAll('[aria-label="y-axis tick label"] text')].map((t) => t.textContent);
    expect(ticks).toEqual(["0", "1"]);
  });
});

describe("the Beds view", () => {
  const smallHeadings = (c: HTMLElement) => [...c.querySelectorAll(".sm h4")].map((h) => h.textContent);

  const keyRows = (c: HTMLElement, i: number) =>
    [...(c.querySelectorAll(".comp")[i]?.querySelectorAll(".comp-keys li") ?? [])].map((li) =>
      [...li.querySelectorAll("span")].map((x) => x.textContent).filter(Boolean).join(" "),
    );

  it("breaks down the open beds, charts open and occupied together, and passes axe", async () => {
    const { container } = renderApp("beds/");
    await screen.findByRole("heading", { level: 2, name: "Beds: England" }, T);
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(4), T);
    expect(screen.getByRole("heading", { level: 3, name: /^G&A bed occupancy, England/ })).toBeTruthy();
    // 14 Dec 2025: 1,560 of 1,640 occupied, 7 void at each trust; RH5's core beds are 5 short.
    expect(keyRows(container, 0)).toEqual(["Occupied 1,560 95.1%", "Void 14 0.9%", "Free 66 4.0%", "Open beds 1,640 100%"]);
    expect(keyRows(container, 1)).toEqual(["Core 1,595 97.3%", "Escalation 40 2.4%", "Other / unexplained 5 0.3%", "Open beds 1,640 100%"]);
    expect(container.textContent).toContain("Core and escalation beds don't add up to the open beds.");
    expect(screen.getByRole("heading", { level: 3, name: /^Beds open and occupied, England/ })).toBeTruthy();
    expect(smallHeadings(container)).toEqual(["Spare G&A beds", "G&A void beds", "G&A core beds open", "Escalation beds open"]);
    expect(screen.getByRole("heading", { level: 3, name: /^Patients by length of stay, England/ })).toBeTruthy();
    expect(container.textContent).toContain(
      "On 14 Dec 2025, 640 beds were occupied by patients with a length of stay of 7 days or more in England, 440 of 14 days or more and 240 of 21 days or more.",
    );
    expect(screen.getAllByRole("button", { name: "Download CSV" })).toHaveLength(7);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("names every line in the open and occupied table", async () => {
    // Seasons lined up by date, so the first column is the day and month.
    const { container } = renderApp("beds/?align=0");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(4), T);
    const block = screen.getByRole("heading", { level: 3, name: /^Beds open and occupied/ }).closest("section") as HTMLElement;
    fireEvent.click(within(block).getByRole("button", { name: "Show as table" }));
    const heads = within(block).getAllByRole("columnheader").map((h) => h.textContent?.replace(/[↕▲▼]/g, ""));
    expect(heads).toEqual(["Day", "Open", "Occupied", "Open 2024-25", "Occupied 2024-25"]);
    fireEvent.click(within(block).getByRole("checkbox", { name: "Start y axis at zero" }));
    await waitFor(() => expect(liveText()).toBe("Y axis starts at zero."));
    expect(block.textContent).toContain("The y axis starts at zero");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("switches bed type, records it in the URL and announces it", async () => {
    const { container } = renderApp("beds/");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(4), T);
    fireEvent.change(screen.getByLabelText("Bed type"), { target: { value: "cc" } });
    await waitFor(() => expect(window.location.search).toContain("beds=cc"));
    await waitFor(() => expect(liveText()).toBe("Showing Adult critical care beds for England."));
    // 34 of 40 beds at each of two trusts on the last day.
    expect(container.querySelector(".summary")?.textContent).toMatch(/^On Sunday, 14 Dec 2025, 85\.0% of open adult critical care beds were occupied in England/);
    // No void, core or escalation beds for critical care.
    expect(keyRows(container, 0)).toEqual(["Occupied 68 85.0%", "Spare 12 15.0%", "Open beds 80 100%"]);
    expect(container.querySelectorAll(".comp")).toHaveLength(1);
    expect(smallHeadings(container)).toEqual(["Spare adult critical care beds"]);
    expect(screen.queryByRole("heading", { name: /core and escalation/ })).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("says when a trust reports nothing for a bed type", async () => {
    const { container } = renderApp("beds/?place=RH5&beds=picu");
    await screen.findByRole("heading", { level: 3, name: /^Paediatric intensive care bed occupancy, Somerset/ }, T);
    expect(container.querySelector(".summary")?.textContent).toBe(
      "No figures were reported for this measure at Somerset NHS Foundation Trust in 2025-26.",
    );
    expect(container.textContent).toContain("No figures reported for this measure.");
  });
});

describe("the Illness view", () => {
  it("shows flu, D&V and RSV, and passes axe", async () => {
    const { container } = renderApp("illness/");
    await screen.findByRole("heading", { level: 2, name: "Illness: England" }, T);
    expect(document.title).toBe("Illness - UEC Daily SitRep Explorer");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(8), T);
    expect(screen.getByRole("heading", { level: 3, name: /^Beds occupied by lab-confirmed flu, England/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: /^Beds closed: D&V or norovirus, England/ })).toBeTruthy();
    expect([...container.querySelectorAll(".sm h4")].map((h) => h.textContent)).toEqual([
      "G&A beds occupied: flu",
      "Critical care beds occupied: flu",
      "Adult beds closed: D&V or norovirus",
      "Unoccupied adult beds closed: D&V or norovirus",
      "Paediatric beds closed: D&V or norovirus",
      "Unoccupied paediatric beds closed: D&V or norovirus",
      "Paediatric beds closed: RSV",
      "Unoccupied paediatric beds closed: RSV",
    ]);
    const summaries = [...container.querySelectorAll(".sm-sum")].map((p) => p.textContent);
    expect(summaries[0]).toContain("On Sunday, 14 Dec 2025, 60 general and acute beds were occupied by laboratory-confirmed cases of influenza in England");
    expect(summaries[1]).toContain("2 critical care beds were occupied");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows COVID-19 beds, which earlier seasons don't have", async () => {
    const { container } = renderApp("illness/");
    await screen.findByRole("heading", { level: 3, name: /^Beds occupied by COVID-19, England/ }, T);
    // 10 + d % 6 at each of RAL and RH5, on day 20.
    expect(container.textContent).toContain("On Sunday, 14 Dec 2025, 24 beds were occupied by patients with confirmed COVID-19 in England");
    expect(container.textContent).toContain("Published only since 2026-27, so earlier seasons have no line.");
  });
});

describe("the Staff view", () => {
  it("shows staff absences for England, and passes axe", async () => {
    const { container } = renderApp("staff/");
    await screen.findByRole("heading", { level: 2, name: "Staff: England" }, T);
    expect(document.title).toBe("Staff absences - UEC Daily SitRep Explorer");
    expect(screen.getByRole("link", { name: "Staff" }).getAttribute("aria-current")).toBe("page");
    await screen.findByRole("heading", { level: 3, name: /^Staff absent, England/ }, T);
    // 50 + 2d at each of RAL and RH5, on day 20.
    expect(container.textContent).toContain(
      "On Sunday, 14 Dec 2025, 180 staff were absent from work through sickness or self-isolation in England",
    );
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows a trust's staff absences from staff_daily", async () => {
    const { container } = renderApp("staff/?place=RH5");
    await screen.findByRole("heading", { level: 3, name: /^Staff absent, Somerset NHS Foundation Trust/ }, T);
    expect(container.textContent).toContain("On Sunday, 14 Dec 2025, 90 staff were absent");
  });
});

describe("the Regions and trusts view", () => {
  async function regions(search = "") {
    const r = renderApp(`regions/${search}`);
    await waitFor(() => expect(r.container.querySelectorAll(".sm").length).toBeGreaterThan(0), T);
    return r;
  }
  const bodyRows = (name: RegExp) =>
    within(screen.getByRole("table", { name })).getAllByRole("row").slice(1).map((r) => r.textContent);

  it("ranks the regions in a table, charts each one, and passes axe", async () => {
    const { container } = await regions();
    expect(document.title).toBe("Regions and trusts - UEC Daily SitRep Explorer");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Regions and trusts: regions of England");
    // London (RAL) 880 of 920; South West (RH5) 680 of 720. A year earlier (Sun 15 Dec
    // 2024) London also had RAP: 1,240 of 1,320; South West 670 of 710.
    expect(bodyRows(/latest figures for the regions/)).toEqual([
      "London95.7%880 of 920 beds▲ up 1.5 points93.9%95.7%on 14 Dec 2025",
      "South West94.4%680 of 720 beds▲ up 1.9 points94.4%94.4%on 14 Dec 2025",
    ]);
    expect(container.textContent).toContain("On 14 Dec 2025, London had the highest figure, 95.7%, and South West the lowest, 94.4%.");
    expect([...container.querySelectorAll(".sm h4")].map((h) => h.textContent)).toEqual(["London", "South West"]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("sorts the table by any column, and announces it", async () => {
    await regions();
    const names = () => bodyRows(/latest figures for the regions/).map((r) => r?.split(/\d/)[0]);
    const table = () => screen.getByRole("table", { name: /latest figures for the regions/ });
    // Up 1.5 points in London, 1.9 in South West.
    fireEvent.click(within(table()).getByRole("button", { name: /Change on a week earlier/ }));
    await waitFor(() => expect(liveText()).toBe("Sorted by change on a week earlier, descending."));
    expect(names()).toEqual(["South West", "London"]);
    expect(within(table()).getAllByRole("columnheader")[2]?.getAttribute("aria-sort")).toBe("descending");
    fireEvent.click(within(table()).getByRole("button", { name: /Change on a week earlier/ }));
    await waitFor(() => expect(liveText()).toBe("Sorted by change on a week earlier, ascending."));
    expect(names()).toEqual(["London", "South West"]);
    fireEvent.click(within(table()).getByRole("button", { name: /Region/ }));
    expect(names()).toEqual(["South West", "London"]);
  });

  it("gives each small multiple its own scale when asked", async () => {
    const { container } = await regions("?measure=open");
    const ticks = () =>
      [...container.querySelectorAll(".sm")].map((sm) =>
        [...sm.querySelectorAll('[aria-label="y-axis tick label"] text')].map((t) => t.textContent).join(" "),
      );
    await waitFor(() => expect(ticks().every((t) => t.length > 0)).toBe(true), T);
    const [london, southWest] = ticks();
    expect(london).toBe("0 500 1,000 1,500");
    expect(southWest).toBe(london);
    expect(container.textContent).toContain("The charts share one scale, so their heights compare.");

    fireEvent.click(screen.getByRole("checkbox", { name: "Same scale for every chart" }));
    await waitFor(() => expect(liveText()).toBe("Each chart on its own scale."));
    expect(window.location.search).toContain("scale=own");
    expect(container.textContent).toContain("Each chart has its own scale: compare shapes, not heights.");

    // London (1,320 open a year earlier, with RAP) sets the shared scale; South West (720) has its own.
    await waitFor(() => expect(ticks()).toEqual([london, "0 250 500 750"]));

    fireEvent.click(screen.getByRole("checkbox", { name: "Same scale for every chart" }));
    await waitFor(() => expect(liveText()).toBe("Every chart on one scale."));
    expect(window.location.search).not.toContain("scale=");
  });

  it("links each region to its overview", async () => {
    await regions();
    const link = screen.getByRole("link", { name: "London" });
    expect(link.getAttribute("href")).toBe("/?place=R%3ALondon");
    fireEvent.click(link);
    await screen.findByRole("heading", { level: 2, name: "London overview" }, T);
    expect(window.location.pathname + window.location.search).toBe("/?place=R%3ALondon");
  });

  it("charts only the areas ticked, and records them in the URL", async () => {
    const { container } = await regions();
    fireEvent.click(screen.getByRole("checkbox", { name: "London" }));
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(1));
    expect(window.location.search).toContain("areas=R%3ASouth+West");
    await waitFor(() => expect(liveText()).toBe("London hidden. Charting 1 of 2 regions."));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(0));
    expect(container.textContent).toContain("Pick at least one area to chart.");
    fireEvent.click(screen.getByRole("button", { name: "Chart all" }));
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(2));
    expect(window.location.search).not.toContain("areas=");
  });

  it("compares the charted regions on one chart for one season, and changes season", async () => {
    const { container } = await regions();
    const cmp = () => screen.getByRole("heading", { level: 3, name: /regions compared/ }).closest("section") as HTMLElement;
    await waitFor(() => expect(cmp().textContent).toContain(
      "On 14 Dec 2025, the last day of 2025-26 shown, London had the highest figure, 95.7%, and South West the lowest, 94.4%.",
    ), T);
    expect(within(cmp()).getByLabelText("Season")).toHaveProperty("value", "2025-26");
    fireEvent.change(within(cmp()).getByLabelText("Season"), { target: { value: "2024-25" } });
    await waitFor(() => expect(window.location.search).toContain("season=2024-25"));
    await waitFor(() => expect(liveText()).toBe("Comparing 2 regions in 2024-25."));
    // 22 Dec 2024: London (RAL and RAP) 1,268 of 1,320; South West 684 of 710.
    await waitFor(() => expect(cmp().textContent).toContain(
      "On 22 Dec 2024, the last day of 2024-25 shown, South West had the highest figure, 96.3%, and London the lowest, 96.1%.",
    ), T);
    fireEvent.click(within(cmp()).getByRole("button", { name: "Show as table" }));
    const heads = within(cmp()).getAllByRole("columnheader").map((h) => h.textContent?.replace(/[↕▲▼]/g, ""));
    expect(heads).toEqual(["Day", "London", "South West"]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("follows the areas ticked in the comparison chart", async () => {
    await regions();
    fireEvent.click(screen.getByRole("checkbox", { name: "London" }));
    const cmp = screen.getByRole("heading", { level: 3, name: /regions compared/ }).closest("section") as HTMLElement;
    await waitFor(() => expect(cmp.textContent).toContain("the figure for South West was 94.4%"));
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(cmp.textContent).toContain("Pick at least one area to chart."));
  });

  it("compares the trusts in a region", async () => {
    const { container } = await regions();
    fireEvent.change(screen.getByLabelText("Compare"), { target: { value: "R:South West" } });
    await waitFor(() => expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Regions and trusts: trusts in South West"));
    await waitFor(() => expect(liveText()).toBe("Showing G&A bed occupancy for 1 trust in South West."));
    expect(window.location.search).toContain("compare=R%3ASouth+West");
    await waitFor(() => expect([...container.querySelectorAll(".sm h4")].map((h) => h.textContent)).toEqual(["Somerset NHS Foundation Trust"]));
    expect(screen.getByRole("link", { name: "Somerset NHS Foundation Trust" }).getAttribute("href")).toContain("place=RH5");
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("the same week in each season", () => {
  it("averages the latest 7 days and the same days a year earlier", async () => {
    const { container } = await ready();
    const table = screen.getByRole("table", { name: /^Average a day: the latest 7 days/ });
    const rows = within(table).getAllByRole("row").slice(1).map((r) => r.querySelector("th")?.textContent);
    expect(rows).toEqual(["2025-26", "2024-25"]);
    expect(container.textContent).toContain(
      "In the 7 days to 14 Dec 2025, general and acute bed occupancy in England averaged 94.3%, against 93.2% a year ago, in the 7 days to 15 Dec 2024.",
    );
  });

  // Week, occupancy and beds open, for each row. England has 2,030 beds open in 2024-25,
  // 1,790 + 6d occupied on day d; 2,000 open in 2023-24, 1,760 + 6d occupied. This season's
  // 1,509 open is 1,640 a day, but only RH5's 720 on 10 Dec, when RAL doesn't report.
  const weeks = () =>
    within(screen.getByRole("table", { name: /^Average a day: the latest 7 days/ }))
      .getAllByRole("row")
      .slice(1)
      .map((r) => [r.querySelector("th")?.textContent, ...[...r.querySelectorAll("td")].slice(0, 3).map((td) => td.textContent)]);

  it.each(["", "&align=0"])("includes any other season shown, on the same days of the week (%s)", async (align) => {
    const { container } = await ready(`?seasons=2025-26,2024-25,2023-24${align}`);
    // Whatever the charts' alignment, Sunday 14 Dec 2025 is compared with the
    // Sunday nearest the same date: 15 Dec 2024 (days 14 to 20) and 17 Dec 2023
    // (days 14 to 20 again).
    expect(weeks()).toEqual([
      ["2025-26", "8 Dec to 14 Dec 2025", "94.3%", "1,509"],
      ["2024-25", "9 Dec to 15 Dec 2024", "93.2%", "2,030"],
      ["2023-24", "11 Dec to 17 Dec 2023", "93.1%", "2,000"],
    ]);
    expect(screen.getByRole("table", { name: /\(same days of the week\)$/ })).toBeTruthy();
    expect(container.textContent).toContain("averaged 94.3%, against 93.2% a year ago, in the 7 days to 15 Dec 2024.");
  });
});

describe("the About view", () => {
  it("has a contents list that links to every section heading", async () => {
    renderApp("about/");
    await screen.findByRole("heading", { level: 2, name: "About the data" }, T);
    const contents = screen.getByRole("navigation", { name: "On this page" });
    const links = within(contents).getAllByRole("link");
    const headings = screen.getAllByRole("heading", { level: 3 });
    expect(links.map((a) => a.getAttribute("href"))).toEqual(headings.map((h) => `#${h.id}`));
    expect(links.map((a) => a.textContent)).toEqual(headings.map((h) => h.textContent));
  });

  it("explains how seasons are compared, and the Overview links to it", async () => {
    const { container } = await ready();
    const link = within(container.querySelector(".figures-hint") as HTMLElement).getByRole("link", { name: "How seasons are compared" });
    expect(link.getAttribute("href")).toBe("/about/#comparisons");
    cleanup();
    renderApp("about/");
    const h = await screen.findByRole("heading", { level: 3, name: "Comparing with earlier seasons" }, T);
    expect(h.id).toBe("comparisons");
    expect(document.body.textContent).toContain("Thursday 31 December 2026 is compared with Thursday 1 January 2026");
  });

  it("opens at the section a link names, without gliding to it", async () => {
    // jsdom has no layout, so no scrollIntoView: record which element it is called on.
    const scrolled: { id: string; options: unknown }[] = [];
    Element.prototype.scrollIntoView = function (this: Element, options?: unknown) {
      scrolled.push({ id: this.id, options });
    };
    try {
      renderApp("about/#validation");
      await screen.findByRole("heading", { level: 2, name: "About the data" }, T);
      expect(document.getElementById("validation")?.tagName).toBe("H3");
      expect(scrolled).toEqual([{ id: "validation", options: { behavior: "instant" } }]);
    } finally {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it("lists footnotes and the validation results, and passes axe", async () => {
    const { container } = renderApp("about/");
    await screen.findByRole("heading", { level: 2, name: "About the data" }, T);
    await waitFor(() => expect(container.textContent).toContain("every check passed"), T);
    expect(container.textContent).toContain("1 figure in the published data fails a soft check.");
    expect(screen.getByRole("link", { name: "Open Government Licence v3.0" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Acknowledgements" })).toBeTruthy();
    expect(container.textContent).toContain("Andy McCann");
    await waitFor(() => expect(container.querySelectorAll("details.footnotes")).toHaveLength(3));
    expect(container.textContent).toContain("Synthetic test data: not real figures.");
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("the Data files and dictionary view", () => {
  it("lists every table with its files and columns, and passes axe", async () => {
    const { container } = renderApp("dictionary/");
    await screen.findByRole("heading", { level: 2, name: "Data files and dictionary" }, T);
    await screen.findByRole("heading", { level: 3, name: "beds_daily" }, T);
    expect(document.title).toBe("Data files and dictionary - UEC Daily SitRep Explorer");
    expect(screen.getByRole("link", { name: "Data" }).getAttribute("aria-current")).toBe("page");
    // Every table, in the order of tables.parquet, in the contents list and as a heading.
    const headings = [...container.querySelectorAll(".prose h3 code")].map((h) => h.textContent);
    expect(headings).toEqual([
      "beds_daily", "illness_daily", "ae_daily", "staff_daily", "region_daily", "england_daily", "trust_seasons",
      "footnotes", "trusts", "validation_issues", "dictionary", "tables", "validation",
    ]);
    const toc = [...container.querySelectorAll(".toc a")].map((a) => a.getAttribute("href"));
    expect(toc).toEqual(["#using", ...headings.map((h) => `#table-${h}`)]);

    const beds = screen.getByRole("heading", { level: 3, name: "beds_daily" }).closest("section") as HTMLElement;
    expect(beds.textContent).toContain("Bed capacity and occupancy: one row per trust per day.");
    // One file per season, newest first, with row counts.
    const files = within(beds).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(files).toEqual([
      "/data/beds_daily/season=2025-26.parquet",
      "/data/beds_daily/season=2024-25.parquet",
      "/data/beds_daily/season=2023-24.parquet",
    ]);
    expect(beds.textContent).toMatch(/season=2025-26\.parquet \([\d,]+ rows\)/);
    const table = within(beds).getByRole("table", { name: "Columns of beds_daily" });
    const rows = within(table).getAllByRole("row");
    expect(rows[1]?.textContent).toBe("seasonkeystringWinter season, e.g. 2025-26");
    expect(within(table).getByRole("rowheader", { name: "long_stay_7_days" })).toBeTruthy();

    const trusts = screen.getByRole("heading", { level: 3, name: "trusts" }).closest("section") as HTMLElement;
    expect(within(trusts).getByRole("link").getAttribute("href")).toBe("/data/trusts.parquet");
    expect(trusts.textContent).toMatch(/File: trusts\.parquet \(\d+ rows?\)\./);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("downloads the dictionary as CSV", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), "blob:test")), revokeObjectURL: vi.fn() }));
    let name = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    renderApp("dictionary/");
    fireEvent.click(await screen.findByRole("button", { name: "Download the dictionary as CSV" }, T));
    expect(name).toBe("dictionary.csv");
    const lines = (await blobs[0]!.text()).trim().split("\n");
    expect(lines[0]).toBe("table,column,type,key,metric,description");
    expect(lines[1]).toBe('beds_daily,season,string,true,false,"Winter season, e.g. 2025-26"');
    expect(lines).toContain("tables,table,string,true,false,Table name");
    await waitFor(() => expect(liveText()).toBe("Downloaded dictionary.csv."));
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
    const { container } = await ready(`?seasons=2025-26,2023-24${place}`);
    expect(box(container) !== null).toBe(shown);
  });

  it("is left off a page that doesn't use the figure", async () => {
    const { container } = renderApp("illness/?seasons=2025-26,2023-24");
    await waitFor(() => expect(container.querySelectorAll(".sm")).toHaveLength(8), T);
    expect(box(container)).toBeNull();
  });
});

describe("edge cases", () => {
  it("renders a season with a single day of data, leaving out week-earlier comparisons", async () => {
    stubGoldFetch(FIXTURE_GOLD, (m) => {
      const cur = m.seasons[m.seasons.length - 1]!;
      cur.period_end = cur.period_start;
    });
    const { container } = await ready();
    // Day 0: RAL 840 of 920, RH5 640 of 720.
    expect(tile(container, 0).querySelector(".big")?.textContent).toBe("90.2%");
    expect(container.querySelectorAll(".tile .delta:not(.delta-year)")).toHaveLength(0);
    const hint = container.querySelector(".figures-hint")?.textContent;
    expect(hint).not.toContain("A week earlier");
    // Mon 24 Nov 2025 is compared with Mon 25 Nov 2024, last season's first day.
    expect(hint).toContain("A year earlier: Mon 25 Nov 2024");
    expect(container.querySelector(".summary")?.textContent).toContain("That is the highest so far this season.");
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
    expect(hint).toContain("A year earlier: Thu 28 Nov 2024");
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
