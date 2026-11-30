import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DataTable, type Column } from "./DataTable";

afterEach(cleanup);

interface Row {
  name: string;
  score: number | null;
}
const rows: Row[] = [
  { name: "B", score: 2 },
  { name: "A", score: null },
  { name: "C", score: 3 },
  { name: "D", score: 1 },
];
const columns: Column<Row>[] = [
  { key: "name", label: "Name", rowHeader: true, render: (r) => r.name },
  { key: "score", label: <em>Score</em>, name: "score", render: (r) => r.score ?? "–", sortValue: (r) => r.score },
];

const setup = (onSort = vi.fn()) => {
  render(<DataTable caption="Scores" columns={columns} rows={rows} onSort={onSort} />);
  const names = () => within(screen.getByRole("table")).getAllByRole("rowheader").map((th) => th.textContent);
  const header = () => screen.getByRole("columnheader", { name: /Score/ });
  return { names, header, onSort };
};

describe("DataTable", () => {
  it("is a captioned table in a focusable, labelled scroll region, with row headers", () => {
    const { names } = setup();
    expect(screen.getByRole("table", { name: "Scores" })).toBeTruthy();
    const region = screen.getByRole("region", { name: "Scores, table" });
    expect(region.tabIndex).toBe(0);
    expect(names()).toEqual(["B", "A", "C", "D"]);
    expect(screen.getAllByRole("rowheader")[0]?.getAttribute("scope")).toBe("row");
  });

  it("marks only sortable columns with aria-sort, and makes their headers buttons", () => {
    const { header } = setup();
    expect(header().getAttribute("aria-sort")).toBe("none");
    expect(within(header()).getByRole("button")).toBeTruthy();
    const name = screen.getByRole("columnheader", { name: "Name" });
    expect(name.hasAttribute("aria-sort")).toBe(false);
    expect(within(name).queryByRole("button")).toBeNull();
  });

  it("sorts descending first, then ascending, with missing values last both ways", () => {
    const { names, header, onSort } = setup();
    fireEvent.click(within(header()).getByRole("button"));
    expect(header().getAttribute("aria-sort")).toBe("descending");
    expect(names()).toEqual(["C", "B", "D", "A"]);
    expect(onSort).toHaveBeenLastCalledWith("Sorted by score, descending.");
    fireEvent.click(within(header()).getByRole("button"));
    expect(header().getAttribute("aria-sort")).toBe("ascending");
    expect(names()).toEqual(["D", "B", "C", "A"]);
    expect(onSort).toHaveBeenLastCalledWith("Sorted by score, ascending.");
  });

  it("starts from an initial sort", () => {
    render(<DataTable caption="Scores" columns={columns} rows={rows} initialSort={{ key: "score", dir: 1 }} />);
    expect(within(screen.getByRole("table")).getAllByRole("rowheader").map((th) => th.textContent)).toEqual(["D", "B", "C", "A"]);
  });
});
