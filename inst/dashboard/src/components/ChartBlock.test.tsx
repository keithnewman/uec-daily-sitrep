// The chart frame (table alternative, CSV download) and the chart's keyboard
// crosshair, using the two hand-made seasons in test/series.ts.
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MEASURE } from "../data/measures";
import { stubResizeObserver } from "../test/app";
import { twoSeasons } from "../test/series";
import { ChartBlock } from "./ChartBlock";

beforeEach(stubResizeObserver);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const block = (props: { byWeekday?: boolean; small?: boolean; onAnnounce?: (m: string) => void } = {}) => {
  const byWeekday = props.byWeekday ?? false;
  return render(
    <ChartBlock
      heading="G&A bed occupancy, England"
      measure={MEASURE.occupancy}
      series={twoSeasons("occupancy", byWeekday)}
      summary="A summary."
      notes={["A note about G&A beds."]}
      byWeekday={byWeekday}
      fileStem="occupancy_eng"
      small={props.small}
      onAnnounce={props.onAnnounce}
    />,
  );
};
const chart = () => screen.getByRole("img", { name: /G&A bed occupancy, England\. A summary\./ });
const readout = (c: HTMLElement) => (c.parentElement?.querySelector('.vh[aria-live="polite"]') as HTMLElement).textContent;

describe("ChartBlock", () => {
  it("has a labelled section with a heading, summary, definition and notes", () => {
    block();
    expect(screen.getByRole("region", { name: /G&A bed occupancy, England/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3 }).querySelector("abbr")?.getAttribute("title")).toBe("General and acute");
    expect(screen.getByRole("button", { name: "About G&A bed occupancy" })).toBeTruthy();
    expect(screen.getByText("A summary.")).toBeTruthy();
    expect(screen.getByText(/A note about/).textContent).toBe("A note about G&A beds.");
  });

  it("shows the same data as a table, newest day first", () => {
    block();
    const toggle = screen.getByRole("button", { name: "Show as table" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(toggle.textContent).toBe("Hide table");
    const table = screen.getByRole("table", { name: "G&A bed occupancy, England" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(21);
    const cells = (r: HTMLElement) => [...r.children].map((c) => c.textContent);
    expect(cells(rows[0] as HTMLElement)).toEqual(["14 Dec", "92.0%920 of 1,000 beds", "–"]);
    // 2024-25 ended on 10 Dec.
    expect(cells(rows[4] as HTMLElement)).toEqual(["10 Dec", "91.6%916 of 1,000 beds", "89.6%896 of 1,000 beds"]);
    fireEvent.click(toggle);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("downloads the table as CSV, with each season's own dates", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, {
      createObjectURL: vi.fn((b: Blob) => (blobs.push(b), "blob:test")),
      revokeObjectURL: vi.fn(),
    }));
    let name = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    const onAnnounce = vi.fn();
    block({ byWeekday: true, onAnnounce });
    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    expect(name).toBe("occupancy_eng.csv");
    expect(onAnnounce).toHaveBeenCalledWith("Downloaded occupancy_eng.csv.");
    const lines = (await blobs[0]!.text()).split("\n");
    expect(lines[0]).toBe("date,2025-26_date,2024-25_date,2025-26,2024-25");
    // By weekday, Sun 24 Nov 2024 moves 364 days to Sun 23 Nov 2025, a day before
    // this season starts; Mon 24 Nov 2025 lines up with Mon 25 Nov 2024.
    expect(lines[1]).toBe("2025-11-23,2025-11-23,2024-11-24,,0.88");
    expect(lines[2]).toBe("2025-11-24,2025-11-24,2024-11-25,0.9,0.881");
    // Days after the previous season ended have no value.
    expect(lines.at(-1)).toBe("2025-12-14,2025-12-14,2024-12-15,0.92,");
  });

  it("leaves the download out of small multiples", () => {
    block({ small: true });
    expect(screen.queryByRole("button", { name: "Download CSV" })).toBeNull();
    expect(screen.getByRole("heading", { level: 4 })).toBeTruthy();
  });
});

describe("the chart's keyboard crosshair", () => {
  it("is focusable, described by the visible hint, and starts on the latest value", () => {
    block();
    const c = chart();
    expect(c.tabIndex).toBe(0);
    expect(c.getAttribute("aria-roledescription")).toBe("interactive chart");
    expect(document.getElementById(c.getAttribute("aria-describedby") ?? "")?.textContent).toMatch(/arrow keys/);
    fireEvent.focus(c);
    expect(readout(c)).toBe("2025-26, Sun 14 Dec 2025: 92.0%. 2024-25, Sat 14 Dec 2024: not in season");
    expect(c.querySelector(".xhair-layer")).not.toBeNull();
  });

  it("moves a day with the arrow keys, a week with Page Up and Down, and to the ends with Home and End", () => {
    block();
    const c = chart();
    fireEvent.focus(c);
    fireEvent.keyDown(c, { key: "ArrowLeft" });
    expect(readout(c)).toMatch(/^2025-26, Sat 13 Dec 2025: 91\.9%/);
    fireEvent.keyDown(c, { key: "PageUp" });
    expect(readout(c)).toBe("2025-26, Sat 6 Dec 2025: 91.2%. 2024-25, Fri 6 Dec 2024: 89.2%");
    fireEvent.keyDown(c, { key: "PageDown" });
    fireEvent.keyDown(c, { key: "ArrowRight" });
    expect(readout(c)).toMatch(/^2025-26, Sun 14 Dec 2025/);
    fireEvent.keyDown(c, { key: "Home" });
    expect(readout(c)).toBe("2025-26, Mon 24 Nov 2025: 90.0%. 2024-25, Sun 24 Nov 2024: 88.0%");
    // It stops at the ends.
    fireEvent.keyDown(c, { key: "ArrowLeft" });
    expect(readout(c)).toMatch(/^2025-26, Mon 24 Nov 2025/);
    fireEvent.keyDown(c, { key: "End" });
    expect(readout(c)).toMatch(/^2025-26, Sun 14 Dec 2025/);
  });

  it("gives each previous season its own date when lined up by weekday", () => {
    block({ byWeekday: true });
    const c = chart();
    fireEvent.focus(c);
    fireEvent.keyDown(c, { key: "Home" });
    // 2024-25 starts on a Sunday, which lines up with the day before 2025-26 starts.
    expect(readout(c)).toBe("2025-26, Sun 23 Nov 2025: not in season. 2024-25, Sun 24 Nov 2024: 88.0%");
    fireEvent.keyDown(c, { key: "ArrowRight" });
    expect(readout(c)).toBe("2025-26, Mon 24 Nov 2025: 90.0%. 2024-25, Mon 25 Nov 2024: 88.1%");
  });

  it("hides the crosshair on Escape and on leaving the chart", () => {
    block();
    const c = chart();
    fireEvent.focus(c);
    fireEvent.keyDown(c, { key: "Escape" });
    expect(c.querySelector(".xhair-layer")).toBeNull();
    fireEvent.keyDown(c, { key: "ArrowLeft" });
    expect(c.querySelector(".xhair-layer")).not.toBeNull();
    fireEvent.blur(c);
    expect(c.querySelector(".xhair-layer")).toBeNull();
  });

  it("gives small multiples the same focus, hint and keyboard moves", () => {
    block({ small: true });
    const c = chart();
    expect(c.tabIndex).toBe(0);
    expect(c.getAttribute("aria-roledescription")).toBe("interactive chart");
    expect(document.getElementById(c.getAttribute("aria-describedby") ?? "")?.textContent).toMatch(/arrow keys/);
    fireEvent.focus(c);
    expect(readout(c)).toBe("2025-26, Sun 14 Dec 2025: 92.0%. 2024-25, Sat 14 Dec 2024: not in season");
    fireEvent.keyDown(c, { key: "Home" });
    expect(readout(c)).toBe("2025-26, Mon 24 Nov 2025: 90.0%. 2024-25, Sun 24 Nov 2024: 88.0%");
    expect(c.querySelector(".xhair-layer")).not.toBeNull();
  });

  it("says so instead of drawing an empty chart when nothing was reported", () => {
    render(
      <ChartBlock
        heading="Paediatric beds closed: RSV, Somerset"
        measure={MEASURE.rsv}
        series={twoSeasons("rsv")}
        summary="No figures."
        notes={[]}
        byWeekday={false}
        fileStem="rsv"
      />,
    );
    expect(screen.getByText("No figures reported for this measure.")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });
});
