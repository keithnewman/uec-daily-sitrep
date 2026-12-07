// Comparing seasons: lining previous seasons up with the current one.
import type { Measure } from "../data/measures";
import { isoDate, type DayRow } from "../data/places";

const DAY = 864e5;

/**
 * Moves a date `k` seasons forward into the current season's frame. By calendar
 * date, the day and month stay the same (29 February has no partner, so it is
 * dropped). By weekday, it moves 364 days per season, so Mondays line up.
 */
export function toFrame(date: Date, k: number, byWeekday: boolean): Date | null {
  if (k === 0) return date;
  if (byWeekday) return new Date(date.getTime() + 364 * k * DAY);
  if (date.getUTCMonth() === 1 && date.getUTCDate() === 29) return null;
  return new Date(Date.UTC(date.getUTCFullYear() + k, date.getUTCMonth(), date.getUTCDate()));
}

/** The inverse of toFrame(): the real date `k` seasons back. */
export function fromFrame(x: Date, k: number, byWeekday: boolean): Date {
  if (byWeekday) return new Date(x.getTime() - 364 * k * DAY);
  return new Date(Date.UTC(x.getUTCFullYear() - k, x.getUTCMonth(), x.getUTCDate()));
}

/**
 * The day to compare with `k` seasons earlier, for year-earlier figures and
 * text: the same day of the week, nearest to the same calendar date `k` years
 * back (29 February goes to 28 February). Daily figures have a weekly pattern,
 * so a Tuesday is compared with a Tuesday. One year back this is always 364
 * days, 1 or 2 days later in the calendar; unlike fromFrame(), which charts
 * use, it stays within 3 days of the calendar date however far back it goes.
 */
export function sameWeekdayYearsEarlier(date: Date, k = 1): Date {
  const y = date.getUTCFullYear() - k, mo = date.getUTCMonth();
  const leap = (yr: number) => (yr % 4 === 0 && yr % 100 !== 0) || yr % 400 === 0;
  const day = mo === 1 && date.getUTCDate() === 29 && !leap(y) ? 28 : date.getUTCDate();
  const target = new Date(Date.UTC(y, mo, day));
  // Days from the target's weekday to the wanted one, as -3 to +3.
  const shift = ((((date.getUTCDay() - target.getUTCDay()) % 7) + 10) % 7) - 3;
  return new Date(target.getTime() + shift * DAY);
}

export interface Point {
  /** Position on the chart, in the current season's frame. */
  x: Date;
  /** The real date of the value. */
  date: Date;
  v: number | null;
  row: DayRow;
}

export interface Series {
  season: string;
  /** Seasons back from the current one (0 = current). */
  k: number;
  /** Style slot among previous seasons, most recent first (-1 = current). */
  slot: number;
  points: Point[];
  byX: Map<string, Point>;
  /** In a chart of several measures: the series' name in labels, tooltips and tables (default: the season). */
  label?: string;
  /** CSS class that sets its colour, in place of the season style. */
  cls?: string;
  /** Dash pattern in place of the season style; null for a solid line. */
  dash?: string | null;
  /** Draw a pale band from `lower` up to the value, under the line (nested measures such as long stays). */
  band?: { lower: (row: DayRow) => number | null };
}

/** A series' name: its label in a chart of several measures, otherwise its season. */
export const seriesName = (s: Pick<Series, "season" | "label">) => s.label ?? s.season;

export interface SeasonRows {
  season: string;
  yearEnd: number;
  rows: DayRow[];
}

/**
 * One series per season, current first. Previous seasons with no values for
 * this measure are left out, so they don't draw or label an empty line.
 * `slot` follows the season's position among all previous seasons, so a
 * season keeps its style when others are hidden.
 */
export function buildSeries(
  current: SeasonRows,
  previous: SeasonRows[],
  allPrevious: string[],
  m: Measure,
  byWeekday: boolean,
): Series[] {
  const one = (s: SeasonRows, k: number, slot: number): Series => {
    const points: Point[] = [];
    for (const row of s.rows) {
      const x = toFrame(row.date, k, byWeekday);
      if (x) points.push({ x, date: row.date, v: m.get(row), row });
    }
    return { season: s.season, k, slot, points, byX: new Map(points.map((p) => [isoDate(p.x), p])) };
  };
  return [
    one(current, 0, -1),
    ...previous
      .map((s) => one(s, current.yearEnd - s.yearEnd, allPrevious.indexOf(s.season)))
      .filter((s) => s.points.some((p) => p.v != null)),
  ];
}

/** The latest reported value in a list of rows. */
export function latest(rows: DayRow[], m: Measure): { date: Date; v: number; row: DayRow } | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i] as DayRow;
    const v = m.get(row);
    if (v != null) return { date: row.date, v, row };
  }
  return null;
}

export function valueOn(rows: DayRow[], date: Date, m: Measure): number | null {
  const key = isoDate(date);
  const row = rows.find((r) => isoDate(r.date) === key);
  return row ? m.get(row) : null;
}

/**
 * The average a day over the 7 days ending on `end`, from the days with a
 * figure. Null when none of the 7 days has one.
 */
export function weekMean(rows: DayRow[], end: Date, get: (r: DayRow) => number | null): { mean: number; days: number } | null {
  const from = end.getTime() - 6 * DAY;
  let sum = 0, days = 0;
  for (const r of rows) {
    const t = r.date.getTime();
    if (t < from || t > end.getTime()) continue;
    const v = get(r);
    if (v != null) {
      sum += v;
      days++;
    }
  }
  return days ? { mean: sum / days, days } : null;
}
