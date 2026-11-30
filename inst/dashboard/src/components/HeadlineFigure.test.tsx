import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MEASURE } from "../data/measures";
import { HeadlineFigure } from "./HeadlineFigure";

afterEach(cleanup);

const row = { date: new Date("2025-12-14T00:00:00Z"), ga_total_beds_open: 1640, ga_total_beds_occupied: 1560 };

describe("HeadlineFigure", () => {
  it("shows the value, the counts behind it, and both changes", () => {
    const { container } = render(<HeadlineFigure measure={MEASURE.occupancy} row={row} weekBefore={0.934} yearBefore={0.96} />);
    expect(container.querySelector("dt")?.textContent).toBe("G&A bed occupancy");
    expect(container.querySelector(".big")?.textContent).toBe("95.1%");
    expect(container.querySelector(".sub-v")?.textContent).toBe("1,560 of 1,640 beds");
    const deltas = [...container.querySelectorAll(".delta")].map((d) => d.textContent);
    expect(deltas).toEqual(["▲ up 1.7 points on a week earlier", "▼ down 0.9 points on a year earlier"]);
    // The arrow is decoration: the words carry the direction.
    expect(container.querySelector(".delta b")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("leaves out a comparison with no figure, rather than labelling it", () => {
    const { container } = render(<HeadlineFigure measure={MEASURE.occupancy} row={row} weekBefore={null} yearBefore={0.95} />);
    const deltas = [...container.querySelectorAll(".delta")].map((d) => d.textContent);
    expect(deltas).toEqual(["▲ up 0.1 points on a year earlier"]);
  });

  it("says 'no data' when the latest day has no figure", () => {
    const { container } = render(
      <HeadlineFigure measure={MEASURE.esc} row={{ date: row.date }} weekBefore={10} yearBefore={null} />,
    );
    expect(container.querySelector(".big")?.textContent).toBe("no data");
    expect(container.querySelectorAll(".delta")).toHaveLength(0);
    expect(container.querySelector(".sub-v")).toBeNull();
  });
});
