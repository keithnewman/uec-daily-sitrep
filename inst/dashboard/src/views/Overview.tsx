import { useMemo } from "react";
import { AreaPicker } from "../components/AreaPicker";
import { ChartBlock } from "../components/ChartBlock";
import { HeadlineFigure, figureDeltas, type HeadlineFigureProps } from "../components/HeadlineFigure";
import { Legend } from "../components/Legend";
import { loadParquet, useAsync, type Manifest } from "../data/load";
import { HEADLINE, MEASURE, MEASURES, SMALL_MULTIPLES, type MeasureKey } from "../data/measures";
import {
  ENGLAND, filesFor, isRegion, isTrust, placeIn, placeName, placeOptions, rowsFor,
  type DayRow, type Place,
} from "../data/places";
import type { TrustsRow } from "../data/schema.gen";
import { dLong, dMed } from "../lib/format";
import { buildSeries, fromFrame, valueOn, type SeasonRows } from "../lib/seasons";
import { chartNotes, summarise } from "../lib/summary";
import type { UrlState } from "../state/url";

const DAY = 864e5;

interface OverviewProps {
  manifest: Manifest;
  trusts: TrustsRow[];
  state: UrlState;
  update: (patch: Partial<UrlState>, push?: boolean) => void;
  announce: (message: string) => void;
  /** Previous seasons shown, most recent first. */
  visiblePrevious: string[];
  onToggleSeason: (season: string) => void;
}

export function Overview({ manifest, trusts, state, update, announce, visiblePrevious, onToggleSeason }: OverviewProps) {
  const seasons = manifest.seasons;
  const current = seasons[seasons.length - 1];
  const previous = seasons.slice(0, -1).reverse(); // most recent first
  const lastYear = previous[0];
  const options = useMemo(() => placeOptions(trusts, current?.season ?? ""), [trusts, current]);
  const place: Place = options.some((o) => o.id === state.place) ? state.place : ENGLAND;

  // The current season, last season (for year-earlier comparisons) and any
  // other seasons switched on: only their files are fetched.
  const needed = current
    ? [current, ...previous.filter((s) => s === lastYear || visiblePrevious.includes(s.season))]
    : [];
  const files = needed.flatMap((s) => filesFor(place, s));
  const data = useAsync(
    async () => new Map(await Promise.all(files.map(async (f) => [f, await loadParquet<Record<string, unknown>>(f)] as const))),
    files.join("|"),
  );

  if (!current) return <p>No seasons have been published yet.</p>;

  const name = placeName(place, trusts);
  const where = placeIn(place, trusts);
  const m = MEASURE[state.measure];

  const filterBar = (
    <div className="filters">
      <AreaPicker
        options={options}
        value={place}
        onChange={(p) => {
          update({ place: p }, true);
          announce(`Showing ${m.label} for ${placeName(p, trusts)}.`);
        }}
      />
      <div className="field">
        <label htmlFor="measure">Measure</label>
        <select
          id="measure"
          value={state.measure}
          onChange={(e) => {
            const key = e.target.value as MeasureKey;
            update({ measure: key });
            announce(`Showing ${MEASURE[key].label} for ${name}.`);
          }}
        >
          {MEASURES.map((x) => (
            <option key={x.key} value={x.key}>
              {x.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const heading = (
    <div className="view-head">
      <h2>
        {name}
        {isTrust(place) ? <span className="code"> {place}</span> : " overview"}
      </h2>
      <p>
        {place === ENGLAND
          ? "Latest daily position for all acute trusts in England"
          : isRegion(place)
            ? `Latest daily position for the ${name} region, adding up its acute trusts`
            : `Latest daily position for this trust in the ${trusts.find((t) => t.trust_code === place)?.region ?? ""} region`}
        , {current.season} season. Figures are as published, and have passed the pipeline's validation checks.
      </p>
    </div>
  );

  if (data.error) {
    return (
      <>
        {filterBar}
        {heading}
        <p role="alert">The figures couldn't be loaded: {data.error.message} Reload the page to try again.</p>
      </>
    );
  }
  if (data.loading || !data.data) {
    return (
      <>
        {filterBar}
        {heading}
        <p aria-busy="true">Loading figures…</p>
      </>
    );
  }

  const tables = data.data;
  const rowsOf = (s: (typeof seasons)[number]): SeasonRows => ({ season: s.season, yearEnd: s.year_end, rows: rowsFor(place, s, tables) });
  const cur = rowsOf(current);
  const ly = lastYear ? rowsOf(lastYear) : undefined;
  const shownPrevious = previous.filter((s) => visiblePrevious.includes(s.season)).map(rowsOf);
  const prevNames = previous.map((s) => s.season);
  const visibleSeasons = [current.season, ...visiblePrevious];
  const mergers = trusts
    .filter((t) => t.successor_code === place && t.merged_on)
    .map((t) => ({ name: t.trust_name ?? t.trust_code, code: t.trust_code, on: t.merged_on as Date }));

  const lastRow = cur.rows[cur.rows.length - 1] as DayRow;
  const weekDate = new Date(lastRow.date.getTime() - 7 * DAY);
  const yearDate = fromFrame(lastRow.date, 1, state.align);
  const figures: HeadlineFigureProps[] = HEADLINE.map((k) => ({
    measure: MEASURE[k],
    row: lastRow,
    weekBefore: valueOn(cur.rows, weekDate, MEASURE[k]),
    yearBefore: ly ? valueOn(ly.rows, yearDate, MEASURE[k]) : null,
  }));
  const anyWeek = figures.some((f) => figureDeltas(f).week);
  const anyYear = figures.some((f) => figureDeltas(f).year);

  const legend = (
    <Legend current={current.season} previous={prevNames} visible={visiblePrevious} onToggle={onToggleSeason} />
  );
  const block = (key: MeasureKey, small: boolean, title: string) => {
    const mm = MEASURE[key];
    return (
      <ChartBlock
        key={key}
        heading={title}
        measure={mm}
        series={buildSeries(cur, shownPrevious, prevNames, mm, state.align)}
        summary={summarise({ m: mm, current: cur, previous: ly, placeIn: where, byWeekday: state.align })}
        notes={small ? [] : chartNotes({ m: mm, currentRows: cur.rows, visibleSeasons, byWeekday: state.align, isTrust: isTrust(place), mergers })}
        byWeekday={state.align}
        fileStem={`${key}_${(isRegion(place) ? place.slice(2) : place).replace(/\W+/g, "_").toLowerCase()}`}
        legend={small ? undefined : legend}
        small={small}
        onAnnounce={announce}
      />
    );
  };

  return (
    <>
      {filterBar}
      {heading}
      <section aria-labelledby="figures-h">
        <h3 id="figures-h" className="vh">
          Latest figures, {dMed.format(lastRow.date)}
        </h3>
        <dl className="tiles">
          {figures.map((f) => (
            <HeadlineFigure key={f.measure.key} {...f} />
          ))}
        </dl>
        <p className="hint figures-hint">
          Latest figures: {dLong.format(lastRow.date)}.{" "}
          {anyWeek && <>A week earlier: {dLong.format(weekDate)}. </>}
          {anyYear && <>A year earlier: {dLong.format(yearDate)} ({state.align ? "same day of the week" : "same date"}). </>}
          Arrows show direction only; they don't mean better or worse.
        </p>
      </section>
      {block(m.key, false, `${m.label}, ${name}`)}
      <section className="block" aria-labelledby="sm-h">
        <h3 id="sm-h">Other winter pressures, {name}</h3>
        <p className="summary">Each chart has its own scale. Compare shapes over the winter, not heights between charts.</p>
        {legend}
        <div className="small-multiples">
          {SMALL_MULTIPLES.filter((k) => k !== m.key).map((k) => block(k, true, MEASURE[k].label))}
        </div>
      </section>
    </>
  );
}
