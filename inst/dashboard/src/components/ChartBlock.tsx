import { useId, useState, type ReactNode } from "react";
import type { Measure } from "../data/measures";
import { isoDate } from "../data/places";
import { dLong, dShort, fmt } from "../lib/format";
import { fromFrame, seriesName, type Series } from "../lib/seasons";
import { Abbr } from "./Abbr";
import { DataTable, type Column } from "./DataTable";
import { InfoTip } from "./InfoTip";
import { LineChart } from "./LineChart";

interface ChartBlockProps {
  heading: string;
  measure: Measure;
  series: Series[];
  summary: string;
  notes: string[];
  byWeekday: boolean;
  /** File name stem for the CSV download. */
  fileStem: string;
  legend?: ReactNode;
  small?: boolean;
  /** Offer the CSV download; by default only full-size charts do. */
  csv?: boolean;
  yMax?: number;
  yMin?: number;
  /** Several measures on one chart (see LineChart). */
  multi?: boolean;
  /** Start a count axis at zero (the default). */
  zero?: boolean;
  /** Shade this season's lines down to the baseline when the axis starts at zero. */
  shadeCurrent?: boolean;
  /** Room for direct labels at the right, in px (see LineChart). */
  labelSpace?: number;
  /** Extra controls beside the table and CSV buttons. */
  controls?: ReactNode;
  onAnnounce?: (message: string) => void;
}

interface TableRow {
  x: Date;
  cells: { season: string; v: number | null; date: Date; detail: string | null }[];
}

function tableRows(series: Series[], byWeekday: boolean): TableRow[] {
  const days = new Map<string, Date>();
  series.forEach((s) => s.points.forEach((p) => days.set(isoDate(p.x), p.x)));
  return [...days.values()]
    .sort((a, b) => a.getTime() - b.getTime())
    .map((x) => ({
      x,
      cells: series.map((s) => {
        const p = s.byX.get(isoDate(x));
        // A day with no value still gets the season's own date, as in the tooltip.
        return { season: seriesName(s), v: p?.v ?? null, date: p?.date ?? fromFrame(x, s.k, byWeekday), detail: null as string | null };
      }),
    }));
}

/**
 * Every chart's frame: a heading with its definition, a written summary, the
 * legend, the chart, notes, and a table alternative with a CSV download.
 */
export function ChartBlock({ heading, measure, series, summary, notes, byWeekday, fileStem, legend, small = false, csv = !small, yMax, yMin, multi = false, zero = true, shadeCurrent = false, labelSpace, controls, onAnnounce }: ChartBlockProps) {
  const id = useId();
  const [showTable, setShowTable] = useState(false);
  const rows = tableRows(series, byWeekday);
  for (const r of rows) {
    r.cells.forEach((c, i) => {
      const p = series[i]?.byX.get(isoDate(r.x));
      c.detail = p && measure.detail ? measure.detail(p.row) : null;
    });
  }
  const columns: Column<TableRow>[] = [
    {
      key: "day",
      name: "date",
      label: byWeekday ? `Date in ${series[0]?.season ?? ""}` : "Day",
      rowHeader: true,
      render: (r) => (byWeekday ? dLong.format(r.x) : dShort.format(r.x)),
      sortValue: (r) => r.x.getTime(),
    },
    ...series.map((s, i): Column<TableRow> => ({
      key: seriesName(s),
      name: seriesName(s),
      label: seriesName(s),
      sortValue: (r) => r.cells[i]?.v ?? null,
      render: (r) => {
        const c = r.cells[i];
        if (!c) return "–";
        return (
          <>
            {c.v == null ? "–" : fmt(measure, c.v)}
            {c.detail && <span className="sub">{c.detail}</span>}
            {byWeekday && s.k > 0 && <span className="sub">{dLong.format(c.date)}</span>}
          </>
        );
      },
    })),
  ];

  const downloadCsv = () => {
    const head = ["date", ...series.map((s) => `${seriesName(s)}_date`), ...series.map(seriesName)];
    const lines = rows.map((r) =>
      [isoDate(r.x), ...r.cells.map((c) => isoDate(c.date)), ...r.cells.map((c) => (c.v == null ? "" : String(c.v)))].join(","),
    );
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${fileStem}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    onAnnounce?.(`Downloaded ${fileStem}.csv.`);
  };

  const Heading = small ? "h4" : "h3";
  return (
    <section className={small ? "sm" : "block"} aria-labelledby={`${id}-h`}>
      <Heading id={`${id}-h`}>
        <Abbr text={heading} />
        <InfoTip measure={measure.key} name={measure.label} />
      </Heading>
      <p className={small ? "sm-sum" : "summary"}>{summary}</p>
      {legend}
      <LineChart series={series} measure={measure} label={`${heading}. ${summary}`} small={small} hintId={`${id}-hint`} byWeekday={byWeekday} yMax={yMax} yMin={yMin} multi={multi} zero={zero} shadeCurrent={shadeCurrent} labelSpace={labelSpace} />
      <p className="hint" id={`${id}-hint`}>
        Hover over the chart, or focus it and use the arrow keys, to read daily values for every season shown. Page Up and Page Down move a week.
      </p>
      {notes.map((n) => (
        <p className="note" key={n}>
          <Abbr text={n} />
        </p>
      ))}
      <div className="actions">
        {controls}
        <button type="button" className="btn" aria-expanded={showTable} aria-controls={`${id}-table`} onClick={() => setShowTable(!showTable)}>
          {showTable ? "Hide table" : "Show as table"}
        </button>
        {csv && (
          <button type="button" className="btn" onClick={downloadCsv}>
            Download CSV
          </button>
        )}
      </div>
      <div id={`${id}-table`} hidden={!showTable}>
        {showTable && <DataTable caption={heading} columns={columns} rows={rows} initialSort={{ key: "day", dir: -1 }} onSort={onAnnounce} />}
      </div>
    </section>
  );
}
