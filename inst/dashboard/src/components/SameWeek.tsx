import { MEASURE, type MeasureKey } from "../data/measures";
import { dMed, dShort, fmt } from "../lib/format";
import { sameWeekdayYearsEarlier, weekMean, type SeasonRows } from "../lib/seasons";
import { viewHref } from "../state/url";
import { Abbr } from "./Abbr";
import { DataTable, type Column } from "./DataTable";

const DAY = 864e5;
/** The measures compared, in column order. */
export const SAME_WEEK: MeasureKey[] = ["occupancy", "open", "occ", "spare", "flu", "noro", "esc"];

interface Row {
  season: string;
  end: Date;
  values: (number | null)[];
}

interface SameWeekProps {
  /** The current season, then previous seasons, most recent first. */
  seasons: SeasonRows[];
  currentYearEnd: number;
  /** The current season's latest day. */
  end: Date;
  placeIn: string;
  onSort?: (message: string) => void;
}

/**
 * The latest 7 days, and the same 7 days in previous seasons: the average a
 * day of the key measures, as a table with a sentence comparing occupancy.
 * Previous seasons' weeks end on the same day of the week, nearest the same
 * date, whatever the charts' alignment.
 */
export function SameWeek({ seasons, currentYearEnd, end, placeIn, onSort }: SameWeekProps) {
  const rows: Row[] = seasons.map((s) => {
    const k = currentYearEnd - s.yearEnd;
    const e = k === 0 ? end : sameWeekdayYearsEarlier(end, k);
    return { season: s.season, end: e, values: SAME_WEEK.map((key) => weekMean(s.rows, e, MEASURE[key].get)?.mean ?? null) };
  });
  const week = (e: Date) => `${dShort.format(new Date(e.getTime() - 6 * DAY))} to ${dMed.format(e)}`;

  const columns: Column<Row>[] = [
    { key: "season", name: "season", label: "Season", rowHeader: true, render: (r) => r.season, sortValue: (r) => r.season },
    { key: "week", name: "week", label: "Week", render: (r) => week(r.end), sortValue: (r) => r.end.getTime() },
    ...SAME_WEEK.map((key, i): Column<Row> => ({
      key,
      name: MEASURE[key].label,
      label: <Abbr text={MEASURE[key].label} />,
      render: (r) => (r.values[i] == null ? "–" : fmt(MEASURE[key], r.values[i])),
      sortValue: (r) => r.values[i] ?? null,
    })),
  ];

  const [now, before] = rows;
  let summary = "";
  if (now) {
    const occ = now.values[0];
    summary =
      occ == null
        ? `No general and acute bed occupancy figures were reported ${placeIn} in the 7 days to ${dMed.format(now.end)}.`
        : `In the 7 days to ${dMed.format(now.end)}, general and acute bed occupancy ${placeIn} averaged ${fmt(MEASURE.occupancy, occ)}`;
    if (occ != null) {
      const then = before?.values[0];
      summary += then != null && before ? `, against ${fmt(MEASURE.occupancy, then)} a year ago, in the 7 days to ${dMed.format(before.end)}.` : ".";
    }
  }

  return (
    <section className="block" aria-labelledby="same-week-h">
      <h3 id="same-week-h">The same week in each season</h3>
      <p className="summary">
        <Abbr text={summary} />
      </p>
      <DataTable
        caption={`Average a day: the latest 7 days and the same 7 days in previous seasons (same days of the week)`}
        columns={columns}
        rows={rows}
        onSort={onSort}
      />
      <p className="note">
        Averages leave out days with no figure. Last season is always included; switch others on in a chart legend.{" "}
        <a href={`${viewHref("about")}#comparisons`}>How seasons are compared</a>.
      </p>
    </section>
  );
}
