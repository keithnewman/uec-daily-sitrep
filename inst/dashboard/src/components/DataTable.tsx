import { useState, type ReactNode } from "react";

export interface Column<R> {
  key: string;
  label: ReactNode;
  /** Text label for announcements, when `label` has markup. */
  name?: string;
  render: (row: R) => ReactNode;
  /** Value to sort by; columns without one can't be sorted. */
  sortValue?: (row: R) => number | string | null;
  rowHeader?: boolean;
}

interface DataTableProps<R> {
  caption: string;
  columns: Column<R>[];
  rows: R[];
  initialSort?: { key: string; dir: 1 | -1 };
  onSort?: (message: string) => void;
}

/**
 * A native table with a caption, column and row headers, and sortable columns:
 * each sortable header is a <button>, and the header carries aria-sort.
 */
export function DataTable<R>({ caption, columns, rows, initialSort, onSort }: DataTableProps<R>) {
  const [sort, setSort] = useState(initialSort);
  const col = columns.find((c) => c.key === sort?.key);
  const sorted =
    col?.sortValue && sort
      ? [...rows].sort((a, b) => {
          const x = col.sortValue!(a), y = col.sortValue!(b);
          if (x == null) return 1;
          if (y == null) return -1;
          return (x > y ? 1 : x < y ? -1 : 0) * sort.dir;
        })
      : rows;

  return (
    // A scrolling box must be focusable so keyboard users can scroll it (axe:
    // scrollable-region-focusable); the region role and label say what it holds.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className="tablebox" tabIndex={0} role="region" aria-label={`${caption}, table`}>
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => {
              const on = sort?.key === c.key;
              return (
                <th key={c.key} scope="col" aria-sort={on ? (sort.dir > 0 ? "ascending" : "descending") : c.sortValue ? "none" : undefined}>
                  {c.sortValue ? (
                    <button
                      type="button"
                      onClick={() => {
                        const dir = on && sort ? (-sort.dir as 1 | -1) : -1;
                        setSort({ key: c.key, dir });
                        onSort?.(`Sorted by ${c.name ?? c.key}, ${dir > 0 ? "ascending" : "descending"}.`);
                      }}
                    >
                      {c.label}
                      <span className="arrow" aria-hidden="true">
                        {on ? (sort.dir > 0 ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row, i) => (
            <tr key={i}>
              {columns.map((c) =>
                c.rowHeader ? (
                  <th key={c.key} scope="row">
                    {c.render(row)}
                  </th>
                ) : (
                  <td key={c.key}>{c.render(row)}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
