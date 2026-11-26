// What the data views share: their props, choosing an area, and loading the
// seasons' rows for it.
import { useMemo, type ReactNode } from "react";
import { AreaPicker } from "../components/AreaPicker";
import { ChartBlock } from "../components/ChartBlock";
import { Legend } from "../components/Legend";
import { loadParquet, useAsync, type Manifest, type SeasonEntry } from "../data/load";
import { MEASURE, type MeasureKey } from "../data/measures";
import {
  ENGLAND, TRUST_TABLES, filesFor, isRegion, isTrust, placeIn, placeName, placeOptions, rowsFor, type Place,
} from "../data/places";
import type { TrustsRow, ValidationIssuesRow } from "../data/schema.gen";
import { buildSeries, type SeasonRows } from "../lib/seasons";
import { chartNotes, summarise } from "../lib/summary";
import type { UrlState } from "../state/url";

export interface ViewProps {
  manifest: Manifest;
  trusts: TrustsRow[];
  /** Failed data-quality checks; null when they couldn't be loaded. */
  issues: ValidationIssuesRow[] | null;
  state: UrlState;
  update: (patch: Partial<UrlState>, push?: boolean) => void;
  announce: (message: string) => void;
  /** Previous seasons shown, most recent first. */
  visiblePrevious: string[];
  onToggleSeason: (season: string) => void;
}

/** The area chosen in the URL (England if it isn't one on offer). */
export function usePlace({ manifest, trusts, state }: ViewProps) {
  const current = manifest.seasons[manifest.seasons.length - 1];
  const options = useMemo(() => placeOptions(trusts, current?.season ?? ""), [trusts, current]);
  const place: Place = options.some((o) => o.id === state.place) ? state.place : ENGLAND;
  return { options, place, name: placeName(place, trusts) };
}

/** The filter bar: the area picker, then any controls of the view's own. */
export function FilterBar({
  view, showing, children,
}: {
  view: ViewProps;
  /** What is being shown, for the announcement: "Showing <this> for <area>." */
  showing: string;
  children?: ReactNode;
}) {
  const { options, place } = usePlace(view);
  return (
    <div className="filters">
      <AreaPicker
        options={options}
        value={place}
        onChange={(p) => {
          view.update({ place: p }, true);
          view.announce(`Showing ${showing} for ${placeName(p, view.trusts)}.`);
        }}
      />
      {children}
    </div>
  );
}

export function PlaceHeading({ view, title, children }: { view: ViewProps; title: string; children: ReactNode }) {
  const { place, name } = usePlace(view);
  return (
    <div className="view-head">
      <h2>
        {title}: {name}
        {isTrust(place) ? <span className="code"> {place}</span> : null}
      </h2>
      <p>{children}</p>
    </div>
  );
}

export interface PlaceSeasons {
  current: SeasonRows;
  lastYear?: SeasonRows;
  /** The previous seasons switched on, most recent first. */
  shown: SeasonRows[];
  /** Every previous season's name, most recent first. */
  previousNames: string[];
}

/**
 * Several areas' daily rows for the current season, last season (for
 * year-earlier comparisons) and any others switched on: only their files are
 * fetched. Areas of one kind share files (every region is in region_daily).
 *
 * React note: this is a custom hook, so each view that calls it gets its own
 * loading state, while the file cache in `loadParquet` is shared. `useMemo`
 * keeps the rows between renders, and rebuilds them only when the files or
 * the areas change.
 */
export function useAreaSeasons(view: ViewProps, places: readonly Place[], trustTables = TRUST_TABLES) {
  const seasons = view.manifest.seasons;
  const current = seasons[seasons.length - 1];
  const previous = seasons.slice(0, -1).reverse(); // most recent first
  const last = previous[0];
  const needed = current
    ? [current, ...previous.filter((s) => s === last || view.visiblePrevious.includes(s.season))]
    : [];
  const files = [...new Set(needed.flatMap((s) => places.flatMap((p) => filesFor(p, s, trustTables))))];
  const data = useAsync(
    async () => new Map(await Promise.all(files.map(async (f) => [f, await loadParquet<Record<string, unknown>>(f)] as const))),
    files.join("|"),
  );

  const tables = data.data;
  // While a newly needed file is on its way, `data` still holds the old files.
  const ready = !!current && !!tables && !data.loading && files.every((f) => tables.has(f));
  const placesKey = places.join("|");
  const visibleKey = view.visiblePrevious.join("|");
  const result = useMemo(() => {
    if (!ready || !current || !tables) return undefined;
    const out = new Map<Place, PlaceSeasons>();
    for (const place of places) {
      const rowsOf = (s: SeasonEntry): SeasonRows => ({ season: s.season, yearEnd: s.year_end, rows: rowsFor(place, s, tables, trustTables) });
      out.set(place, {
        current: rowsOf(current),
        lastYear: last ? rowsOf(last) : undefined,
        shown: previous.filter((s) => view.visiblePrevious.includes(s.season)).map(rowsOf),
        previousNames: previous.map((s) => s.season),
      });
    }
    return out;
    // The keys stand for the arrays, which are new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, tables, placesKey, visibleKey, current, trustTables]);
  return { result, error: data.error };
}

/** One area's rows; see useAreaSeasons(). */
export function usePlaceSeasons(view: ViewProps, trustTables = TRUST_TABLES) {
  const { place } = usePlace(view);
  const places = useMemo(() => [place], [place]);
  const { result, error } = useAreaSeasons(view, places, trustTables);
  return { result: result?.get(place), error };
}

/** The trusts that merged into a place, for chart notes. */
export function mergersInto(place: Place, trusts: readonly TrustsRow[]) {
  return trusts
    .filter((t) => t.successor_code === place && t.merged_on)
    .map((t) => ({ name: t.trust_name ?? t.trust_code, code: t.trust_code, on: t.merged_on as Date }));
}

/** A place as a file name stem: "london", "ral". */
export const fileStemOf = (place: Place) => (isRegion(place) ? place.slice(2) : place).replace(/\W+/g, "_").toLowerCase();

/**
 * Builds the chart blocks for one area's rows: `main` is a full-size chart
 * with the season legend, and `group` puts related small charts side by side.
 */
export function chartKit(view: ViewProps, place: Place, r: PlaceSeasons) {
  const { trusts, state, announce, visiblePrevious, onToggleSeason } = view;
  const visibleSeasons = [r.current.season, ...visiblePrevious];
  const where = placeIn(place, trusts);
  const legend = <Legend current={r.current.season} previous={r.previousNames} visible={visiblePrevious} onToggle={onToggleSeason} />;
  const series = (k: MeasureKey) => buildSeries(r.current, r.shown, r.previousNames, MEASURE[k], state.align);
  const summary = (k: MeasureKey) => summarise({ m: MEASURE[k], current: r.current, previous: r.lastYear, placeIn: where, byWeekday: state.align });

  const main = (k: MeasureKey, heading: string) => (
    <ChartBlock
      key={k}
      heading={heading}
      measure={MEASURE[k]}
      series={series(k)}
      summary={summary(k)}
      notes={chartNotes({ m: MEASURE[k], currentRows: r.current.rows, visibleSeasons, byWeekday: state.align, isTrust: isTrust(place), mergers: mergersInto(place, trusts) })}
      byWeekday={state.align}
      fileStem={`${k}_${fileStemOf(place)}`}
      legend={legend}
      onAnnounce={announce}
    />
  );

  /** Small charts side by side; `shared` puts them on one y scale so their heights compare. */
  const group = (keys: MeasureKey[], shared: boolean) => {
    const charts = keys.map((k) => ({ k, series: series(k) }));
    const yMax = shared ? Math.max(0, ...charts.flatMap((c) => c.series.flatMap((s) => s.points.map((p) => p.v ?? 0)))) : undefined;
    return (
      <div className="side-by-side">
        {charts.map(({ k, series }) => (
          <ChartBlock
            key={k}
            heading={MEASURE[k].label}
            measure={MEASURE[k]}
            series={series}
            summary={summary(k)}
            notes={chartNotes({ m: MEASURE[k], currentRows: r.current.rows, visibleSeasons, byWeekday: false, isTrust: false, mergers: [] })}
            byWeekday={state.align}
            fileStem={`${k}_${fileStemOf(place)}`}
            yMax={yMax}
            small
            csv
            onAnnounce={announce}
          />
        ))}
      </div>
    );
  };

  return { legend, main, group, visibleSeasons };
}

/** The loading or error message shown while a view has no rows. */
export function Pending({ error }: { error?: Error }) {
  return error ? (
    <p role="alert">The figures couldn't be loaded: {error.message} Reload the page to try again.</p>
  ) : (
    <p aria-busy="true">Loading figures…</p>
  );
}
