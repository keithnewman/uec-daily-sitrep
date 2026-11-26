// What the data views share: their props, choosing an area, and loading the
// seasons' rows for it.
import { useMemo, type ReactNode } from "react";
import { AreaPicker } from "../components/AreaPicker";
import { loadParquet, useAsync, type Manifest, type SeasonEntry } from "../data/load";
import {
  ENGLAND, TRUST_TABLES, filesFor, isTrust, placeName, placeOptions, rowsFor, type Place,
} from "../data/places";
import type { TrustsRow, ValidationIssuesRow } from "../data/schema.gen";
import type { SeasonRows } from "../lib/seasons";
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
 * The area's daily rows for the current season, last season (for year-earlier
 * comparisons) and any others switched on: only their files are fetched.
 *
 * React note: this is a custom hook, so each view that calls it gets its own
 * loading state, while the file cache in `loadParquet` is shared.
 */
export function usePlaceSeasons(view: ViewProps, trustTables = TRUST_TABLES) {
  const { place } = usePlace(view);
  const seasons = view.manifest.seasons;
  const current = seasons[seasons.length - 1];
  const previous = seasons.slice(0, -1).reverse(); // most recent first
  const last = previous[0];
  const needed = current
    ? [current, ...previous.filter((s) => s === last || view.visiblePrevious.includes(s.season))]
    : [];
  const files = needed.flatMap((s) => filesFor(place, s, trustTables));
  const data = useAsync(
    async () => new Map(await Promise.all(files.map(async (f) => [f, await loadParquet<Record<string, unknown>>(f)] as const))),
    files.join("|"),
  );

  let result: PlaceSeasons | undefined;
  const tables = data.data;
  // While a newly needed file is on its way, `data` still holds the old files.
  if (current && tables && !data.loading && files.every((f) => tables.has(f))) {
    const rowsOf = (s: SeasonEntry): SeasonRows => ({ season: s.season, yearEnd: s.year_end, rows: rowsFor(place, s, tables, trustTables) });
    result = {
      current: rowsOf(current),
      lastYear: last ? rowsOf(last) : undefined,
      shown: previous.filter((s) => view.visiblePrevious.includes(s.season)).map(rowsOf),
      previousNames: previous.map((s) => s.season),
    };
  }
  return { result, error: data.error };
}

/** The loading or error message shown while a view has no rows. */
export function Pending({ error }: { error?: Error }) {
  return error ? (
    <p role="alert">The figures couldn't be loaded: {error.message} Reload the page to try again.</p>
  ) : (
    <p aria-busy="true">Loading figures…</p>
  );
}
