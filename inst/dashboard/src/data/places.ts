// Places (England, a region or a trust) and their daily rows for a season.
import type { SeasonEntry } from "./load";
import type { MetricName, TrustsRow } from "./schema.gen";

/** "ENG" for England, "R:<region>" for a region, otherwise a trust code. */
export type Place = string;

export const ENGLAND: Place = "ENG";
export const isRegion = (p: Place) => p.startsWith("R:");
export const isTrust = (p: Place) => p !== ENGLAND && !isRegion(p);
export const regionPlace = (region: string): Place => `R:${region}`;

/** One day for one place: the gold metric columns, null when not reported. */
export type DayRow = { date: Date } & Partial<Record<MetricName, number | null>>;

/** The trust tables a view needs unless it says otherwise. */
export const TRUST_TABLES: readonly string[] = ["beds_daily", "illness_daily"];

/** The gold files a place needs for one season. */
export function filesFor(place: Place, season: SeasonEntry, trustTables = TRUST_TABLES): string[] {
  const f = (table: string) => {
    const entry = season.files[table];
    if (!entry) throw new Error(`The manifest has no ${table} file for ${season.season}.`);
    return entry.path;
  };
  if (place === ENGLAND) return [f("england_daily")];
  if (isRegion(place)) return [f("region_daily")];
  return trustTables.map(f);
}

const DAY = 864e5;
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const parseDate = (s: string) => new Date(`${s}T00:00:00Z`);

/**
 * A place's rows for a season, one per day of the workbook's period. Days the
 * place has no row for (a trust that didn't report) get a row of nulls, so
 * charts show a gap rather than joining across it.
 */
export function rowsFor(
  place: Place,
  season: SeasonEntry,
  tables: ReadonlyMap<string, readonly Record<string, unknown>[]>,
  trustTables = TRUST_TABLES,
): DayRow[] {
  const keep = (r: Record<string, unknown>) =>
    place === ENGLAND
      ? r.aggregate === "all_acute_trusts"
      : isRegion(place)
        ? r.region === place.slice(2)
        : r.trust_code === place;
  const byDate = new Map<string, DayRow>();
  for (const path of filesFor(place, season, trustTables)) {
    for (const r of tables.get(path) ?? []) {
      if (!keep(r)) continue;
      const key = isoDate(r.date as Date);
      byDate.set(key, { ...byDate.get(key), ...(r as DayRow) });
    }
  }
  const out: DayRow[] = [];
  const end = parseDate(season.period_end).getTime();
  for (let t = parseDate(season.period_start).getTime(); t <= end; t += DAY) {
    const date = new Date(t);
    out.push({ ...byDate.get(isoDate(date)), date });
  }
  return out;
}

export interface PlaceOption {
  id: Place;
  label: string;
  group: string;
}

/**
 * The places to offer: England, the regions and the trusts in the current
 * season, grouped by region and sorted by name.
 */
export function placeOptions(trusts: readonly TrustsRow[], current: string): PlaceOption[] {
  const live = trusts.filter((t) => t.last_season === current && t.region);
  const regions = [...new Set(live.map((t) => t.region as string))].sort();
  const opts: PlaceOption[] = [
    { id: ENGLAND, label: "England (all acute trusts)", group: "England and regions" },
    ...regions.map((r) => ({ id: regionPlace(r), label: `${r} (region)`, group: "England and regions" })),
  ];
  for (const r of regions) {
    live
      .filter((t) => t.region === r)
      .sort((a, b) => (a.trust_name ?? "").localeCompare(b.trust_name ?? ""))
      .forEach((t) =>
        opts.push({ id: t.trust_code, label: `${t.trust_name} (${t.trust_code})`, group: `${r} trusts` }),
      );
  }
  return opts;
}

export function placeName(place: Place, trusts: readonly TrustsRow[]): string {
  if (place === ENGLAND) return "England";
  if (isRegion(place)) return place.slice(2);
  return trusts.find((t) => t.trust_code === place)?.trust_name ?? place;
}

/** "in England", "in the London region" or "at <trust>", for sentences. */
export function placeIn(place: Place, trusts: readonly TrustsRow[]): string {
  if (place === ENGLAND) return "in England";
  if (isRegion(place)) return `in the ${place.slice(2)} region`;
  return `at ${placeName(place, trusts)}`;
}
