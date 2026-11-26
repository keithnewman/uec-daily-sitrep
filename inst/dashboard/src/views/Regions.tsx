import { useMemo, type MouseEvent } from "react";
import { Abbr } from "../components/Abbr";
import { ChartBlock } from "../components/ChartBlock";
import { DataTable, type Column } from "../components/DataTable";
import { DataWarnings } from "../components/DataWarnings";
import { InfoTip } from "../components/InfoTip";
import { Legend } from "../components/Legend";
import { warningsFor, type Warning } from "../data/issues";
import { MEASURE, OVERVIEW_MENU, type MeasureKey } from "../data/measures";
import { filesFor, isRegion, isTrust, placeIn, placeName, rowsFor, type DayRow, type Place } from "../data/places";
import { dMed, delta, fmt } from "../lib/format";
import { buildSeries, fromFrame, latest, valueOn, type Series } from "../lib/seasons";
import { summarise } from "../lib/summary";
import { loadParquet, useAsync } from "../data/load";
import { Swatch } from "../components/LineChart";
import { toSearch } from "../state/url";
import { fileStemOf, mergersInto, Pending, useAreaSeasons, usePlace, type PlaceSeasons, type ViewProps } from "./common";

const DAY = 864e5;

interface AreaRow {
  id: Place;
  name: string;
  last: { date: Date; v: number; row: DayRow } | null;
  /** Latest value minus the value a week before it. */
  weekChange: number | null;
  yearBefore: number | null;
  peak: { date: Date; v: number } | null;
}

function areaRow(id: Place, name: string, r: PlaceSeasons | undefined, key: MeasureKey, byWeekday: boolean): AreaRow {
  const m = MEASURE[key];
  const last = r ? latest(r.current.rows, m) : null;
  if (!r || !last) return { id, name, last: null, weekChange: null, yearBefore: null, peak: null };
  const before = valueOn(r.current.rows, new Date(last.date.getTime() - 7 * DAY), m);
  let peak = { date: last.date, v: last.v };
  for (const row of r.current.rows) {
    const v = m.get(row);
    if (v != null && v > peak.v) peak = { date: row.date, v };
  }
  return {
    id,
    name,
    last,
    weekChange: before == null ? null : last.v - before,
    yearBefore: r.lastYear ? valueOn(r.lastYear.rows, fromFrame(last.date, 1, byWeekday), m) : null,
    peak,
  };
}

/**
 * Regions and trusts: one measure across the seven regions, or across the
 * trusts in one region, as a sortable table and small multiples. Each small
 * multiple compares seasons in the usual way, so areas are told apart by
 * their headings, not by colour.
 */
export function Regions(view: ViewProps) {
  const { manifest, trusts, issues, state, update, announce, visiblePrevious, onToggleSeason } = view;
  const { options } = usePlace(view);
  const regions = options.filter((o) => isRegion(o.id));
  const compare = regions.some((r) => r.id === state.compare) ? state.compare : "regions";
  const pool = compare === "regions" ? regions : options.filter((o) => o.group === `${compare.slice(2)} trusts`);
  const poolKey = pool.map((o) => o.id).join("|");
  const places = useMemo(() => pool.map((o) => o.id), [poolKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const charted = state.areas ? pool.filter((o) => state.areas?.includes(o.id)) : pool;
  const m = MEASURE[state.measure];
  const { result, error } = useAreaSeasons(view, places);
  const current = manifest.seasons[manifest.seasons.length - 1];

  // The comparison chart's season: every area's rows for that one season.
  const one = manifest.seasons.find((x) => x.season === state.season) ?? current;
  const oneFiles = one ? [...new Set(places.flatMap((p) => filesFor(p, one)))] : [];
  const oneData = useAsync(
    async () => new Map(await Promise.all(oneFiles.map(async (f) => [f, await loadParquet<Record<string, unknown>>(f)] as const))),
    oneFiles.join("|"),
  );
  const oneTables = oneData.data;
  const oneReady = !!one && !!oneTables && !oneData.loading && oneFiles.every((f) => oneTables.has(f));

  const nameOf = (id: Place) => (isRegion(id) ? id.slice(2) : placeName(id, trusts));
  const kind = compare === "regions" ? "regions" : `trusts in the ${compare.slice(2)} region`;
  const countOf = (n: number) =>
    compare === "regions" ? `${n} ${n === 1 ? "region" : "regions"}` : `${n} ${n === 1 ? "trust" : "trusts"} in ${compare.slice(2)}`;

  const filters = (
    <div className="filters">
      <div className="field">
        <label htmlFor="compare">Compare</label>
        <select
          id="compare"
          value={compare}
          onChange={(e) => {
            const next = e.target.value;
            const n = next === "regions" ? regions.length : options.filter((o) => o.group === `${next.slice(2)} trusts`).length;
            update({ compare: next, areas: null }, true);
            announce(`Showing ${m.label} for ${next === "regions" ? `${n} regions` : `${n} ${n === 1 ? "trust" : "trusts"} in ${next.slice(2)}`}.`);
          }}
        >
          <option value="regions">Regions of England</option>
          <optgroup label="Trusts in a region">
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                Trusts in {r.id.slice(2)}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
      <div className="field">
        <label htmlFor="measure">Measure</label>
        <select
          id="measure"
          value={state.measure}
          onChange={(e) => {
            const key = e.target.value as MeasureKey;
            update({ measure: key });
            announce(`Showing ${MEASURE[key].label} for ${countOf(pool.length)}.`);
          }}
        >
          {OVERVIEW_MENU.map((k) => (
            <option key={k} value={k}>
              {MEASURE[k].label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  const heading = (
    <div className="view-head">
      <h2>Regions and trusts: {compare === "regions" ? "regions of England" : `trusts in ${compare.slice(2)}`}</h2>
      <p>
        {compare === "regions"
          ? `The ${regions.length} NHS England regions, each adding up its acute trusts`
          : `The ${pool.length} acute ${pool.length === 1 ? "trust" : "trusts"} in the ${compare.slice(2)} region`}
        , {current?.season} season. Figures are as published.
      </p>
    </div>
  );

  if (!result) {
    return (
      <>
        {filters}
        {heading}
        <Pending error={error} />
      </>
    );
  }

  const visibleSeasons = [current?.season ?? "", ...visiblePrevious];
  const rows = pool.map((o) => areaRow(o.id, nameOf(o.id), result.get(o.id), m.key, state.align));
  const lastDate = rows.reduce<Date | null>((d, r) => (r.last && (!d || r.last.date > d) ? r.last.date : d), null);

  // Every area's current season is in the table; the charted areas' visible seasons are in the charts.
  const warnings =
    issues &&
    (() => {
      const all = new Map<string, Warning>();
      for (const o of pool) {
        const seasons = charted.includes(o) ? visibleSeasons : visibleSeasons.slice(0, 1);
        for (const w of warningsFor(issues, o.id, [{ measure: m, seasons }], trusts)) all.set(w.key, w);
      }
      return [...all.values()];
    })();

  const link = (id: Place) => {
    const target = { ...state, view: "overview" as const, place: id };
    return (
      <a
        href={toSearch(target)}
        onClick={(e: MouseEvent) => {
          e.preventDefault();
          update({ view: "overview", place: id }, true);
          window.scrollTo(0, 0);
        }}
      >
        {nameOf(id)}
      </a>
    );
  };
  const columns: Column<AreaRow>[] = [
    {
      key: "area", name: compare === "regions" ? "region" : "trust", label: compare === "regions" ? "Region" : "Trust", rowHeader: true,
      render: (r) => (
        <>
          {link(r.id)}
          {isTrust(r.id) && <span className="sub">{r.id}</span>}
        </>
      ),
      sortValue: (r) => r.name,
    },
    {
      key: "latest", name: "latest", label: "Latest",
      render: (r) =>
        r.last ? (
          <>
            {fmt(m, r.last.v)}
            {m.detail && <span className="sub">{m.detail(r.last.row)}</span>}
            {lastDate && r.last.date.getTime() !== lastDate.getTime() && <span className="sub">on {dMed.format(r.last.date)}</span>}
          </>
        ) : (
          "No figures"
        ),
      sortValue: (r) => r.last?.v ?? null,
    },
    {
      key: "week", name: "change on a week earlier", label: "Change on a week earlier",
      render: (r) => {
        const d = r.last && r.weekChange != null ? delta(m, r.last.v, r.last.v - r.weekChange) : null;
        return d ? (
          <>
            <span aria-hidden="true">{d.glyph} </span>
            {d.text}
          </>
        ) : (
          "–"
        );
      },
      sortValue: (r) => r.weekChange,
    },
    {
      key: "year", name: "a year earlier", label: "A year earlier",
      render: (r) => (r.yearBefore == null ? "–" : fmt(m, r.yearBefore)),
      sortValue: (r) => r.yearBefore,
    },
    {
      key: "peak", name: "season peak", label: "Season peak",
      render: (r) =>
        r.peak ? (
          <>
            {fmt(m, r.peak.v)}
            <span className="sub">on {dMed.format(r.peak.date)}</span>
          </>
        ) : (
          "–"
        ),
      sortValue: (r) => r.peak?.v ?? null,
    },
  ];

  const ranked = rows.filter((r) => r.last).sort((a, b) => (b.last?.v ?? 0) - (a.last?.v ?? 0));
  const top = ranked[0], bottom = ranked[ranked.length - 1];
  const tableSummary =
    top && bottom && ranked.length > 1 && lastDate
      ? `On ${dMed.format(lastDate)}, ${top.name} had the highest figure, ${fmt(m, top.last?.v)}, and ${bottom.name} the lowest, ${fmt(m, bottom.last?.v)}.`
      : top && lastDate
        ? `On ${dMed.format(lastDate)}, the figure for ${top.name} was ${fmt(m, top.last?.v)}.`
        : `No figures were reported for this measure in ${current?.season}.`;

  // Charts: one per charted area, each comparing seasons.
  const seriesOf = (id: Place): Series[] => {
    const r = result.get(id);
    return r ? buildSeries(r.current, r.shown, r.previousNames, m, state.align) : [];
  };
  const charts = charted.map((o) => ({ o, series: seriesOf(o.id) }));
  const values = charts.flatMap((c) => c.series.flatMap((s) => s.points.map((p) => p.v))).filter((v): v is number => v != null);
  const shared = state.scale === "shared" && values.length > 0;

  const setAreas = (ids: Place[], message: string) => {
    update({ areas: ids.length === pool.length ? null : ids });
    announce(message);
  };
  const legend = <Legend current={current?.season ?? ""} previous={[...manifest.seasons].slice(0, -1).reverse().map((s) => s.season)} visible={visiblePrevious} onToggle={onToggleSeason} />;

  // One season, one line per charted area. Colour follows the area: its place in the
  // list of regions or trusts, when that fits the 8 colours; otherwise its place among
  // those charted, as no more than 8 are drawn.
  const MAX_LINES = 8;
  const slotOf = (o: (typeof pool)[number]) => (pool.length <= MAX_LINES ? pool.indexOf(o) : charted.indexOf(o));
  const shortName = (id: Place) => (isRegion(id) ? id.slice(2) : id);
  const compareSeries: Series[] =
    oneReady && one && oneTables && charted.length <= MAX_LINES
      ? charted.flatMap((o) => {
          const rows = { season: one.season, yearEnd: one.year_end, rows: rowsFor(o.id, one, oneTables) };
          return buildSeries(rows, [], [], m, false).map((x) => ({ ...x, label: shortName(o.id), cls: `s-area${slotOf(o) + 1}`, dash: null }));
        })
      : [];
  const compareSummary = (() => {
    const lasts = compareSeries
      .map((x) => ({ x, p: [...x.points].reverse().find((p) => p.v != null) }))
      .filter((l): l is { x: Series; p: NonNullable<typeof l.p> } => !!l.p)
      .sort((a, b) => (b.p.v ?? 0) - (a.p.v ?? 0));
    const hi = lasts[0], lo = lasts[lasts.length - 1];
    if (!hi || !lo) return `No figures were reported for this measure in ${one?.season}.`;
    const nm = (x: Series) => nameOf(charted.find((o) => shortName(o.id) === x.label)?.id ?? "");
    return lasts.length > 1
      ? `On ${dMed.format(hi.p.date)}, the last day of ${one?.season} shown, ${nm(hi.x)} had the highest figure, ${fmt(m, hi.p.v)}, and ${nm(lo.x)} the lowest, ${fmt(m, lo.p.v)}.`
      : `On ${dMed.format(hi.p.date)}, the figure for ${nm(hi.x)} was ${fmt(m, hi.p.v)}.`;
  })();

  return (
    <>
      {filters}
      {heading}
      <DataWarnings warnings={warnings} />

      <section className="block" aria-labelledby="areas-h">
        <h3 id="areas-h">
          <Abbr text={`${m.label}, ${kind}`} />
          <InfoTip measure={m.key} name={m.label} />
        </h3>
        <p className="summary">
          <Abbr text={tableSummary} />
        </p>
        <DataTable
          caption={`${m.label}: latest figures for the ${kind}`}
          columns={columns}
          rows={rows}
          initialSort={{ key: "latest", dir: -1 }}
          onSort={announce}
        />
        <p className="note">
          {compare === "regions"
            ? "Select a region to see its overview. Region figures add up the trusts that reported each day."
            : "Select a trust to see its overview."}{" "}
          A year earlier is {state.align ? "the same day of the week" : "the same date"} last season.
        </p>
      </section>

      <section className="block" aria-labelledby="pick-h">
        <h3 id="pick-h" className="vh">{compare === "regions" ? "Regions" : "Trusts"} to chart</h3>
        <fieldset className="pick">
          <legend>{compare === "regions" ? "Regions" : "Trusts"} to chart</legend>
          <div className="pick-list">
            {pool.map((o) => {
              const on = charted.includes(o);
              return (
                <label className="check" key={o.id}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => {
                      const next = pool.filter((p) => (p === o ? !on : charted.includes(p))).map((p) => p.id);
                      setAreas(next, `${nameOf(o.id)} ${on ? "hidden" : "charted"}. Charting ${next.length} of ${countOf(pool.length)}.`);
                    }}
                  />
                  {nameOf(o.id)}
                </label>
              );
            })}
          </div>
          <div className="actions">
            <button type="button" className="btn" onClick={() => setAreas(pool.map((o) => o.id), `Charting all ${countOf(pool.length)}.`)}>
              Chart all
            </button>
            <button type="button" className="btn" onClick={() => setAreas([], "No areas charted.")}>
              Clear
            </button>
          </div>
        </fieldset>
      </section>

      <section className="block" aria-labelledby="cmp-h">
        <h3 id="cmp-h">
          <Abbr text={`${m.label}, ${compare === "regions" ? "regions" : "trusts"} compared, ${one?.season ?? ""}`} />
        </h3>
        <div className="field">
          <label htmlFor="cmp-season">Season</label>
          <select
            id="cmp-season"
            value={one?.season ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              update({ season: v === current?.season ? null : v });
              announce(`Comparing ${countOf(charted.length)} in ${v}.`);
            }}
          >
            {[...manifest.seasons].reverse().map((x) => (
              <option key={x.season} value={x.season}>
                {x.season}
                {x === current ? " (this season)" : ""}
              </option>
            ))}
          </select>
        </div>
        {charted.length === 0 ? (
          <p className="summary">Pick at least one area to chart.</p>
        ) : charted.length > MAX_LINES ? (
          <p className="summary">
            Up to {MAX_LINES} areas can be told apart on one chart. Untick some above to compare them here; the charts below show
            every area ticked.
          </p>
        ) : !oneReady ? (
          oneData.error ? <Pending error={oneData.error} /> : <p aria-busy="true">Loading {one?.season}…</p>
        ) : (
          <ChartBlock
            heading={`${m.label}, ${one?.season ?? ""}`}
            measure={m}
            series={compareSeries}
            summary={compareSummary}
            notes={[
              "Each line is one area, labelled at its end. Colours follow the area, not its rank.",
              ...(compare !== "regions" ? ["Lines are labelled with trust codes; the key gives the names. Days a trust didn't report show as gaps."] : []),
            ]}
            byWeekday={false}
            fileStem={`${m.key}_${compare === "regions" ? "regions" : fileStemOf(compare)}_${one?.season ?? ""}`}
            legend={
              <ul className="measure-keys" aria-hidden="true">
                {charted.map((o) => (
                  <li key={o.id}>
                    <Swatch s={{ k: 0, slot: -1, cls: `s-area${slotOf(o) + 1}`, dash: null }} />
                    {nameOf(o.id)}
                    {isTrust(o.id) ? ` (${o.id})` : ""}
                  </li>
                ))}
              </ul>
            }
            multi
            labelSpace={compare === "regions" ? 175 : 60}
            onAnnounce={announce}
          />
        )}
      </section>

      <section className="block" aria-labelledby="sm-h">
        <h3 id="sm-h">
          <Abbr text={`${m.label} over the winter, by ${compare === "regions" ? "region" : "trust"}`} />
        </h3>
        <label className="check">
          <input
            type="checkbox"
            checked={state.scale === "shared"}
            onChange={(e) => {
              update({ scale: e.target.checked ? "shared" : "own" });
              announce(e.target.checked ? "Every chart on one scale." : "Each chart on its own scale.");
            }}
          />
          Same scale for every chart
        </label>
        <p className="summary">
          {charted.length
            ? `Charting ${charted.length} of ${countOf(pool.length)}. ${state.scale === "shared" ? "The charts share one scale, so their heights compare." : "Each chart has its own scale: compare shapes, not heights."}`
            : "Pick at least one area to chart."}
          {compare !== "regions" && " Days a trust didn't report show as gaps, not zeros."}
        </p>
        {legend}
        <div className="small-multiples">
          {charts.map(({ o, series }) => (
            <ChartBlock
              key={o.id}
              heading={nameOf(o.id)}
              measure={m}
              series={series}
              summary={(() => {
                const r = result.get(o.id);
                return r ? summarise({ m, current: r.current, previous: r.lastYear, placeIn: placeIn(o.id, trusts), byWeekday: state.align }) : "";
              })()}
              notes={mergersInto(o.id, trusts).map(
                (g) => `${g.name} (${g.code}) merged into this trust on ${dMed.format(g.on)}; expect a step change at the merger.`,
              )}
              byWeekday={state.align}
              fileStem={`${m.key}_${fileStemOf(o.id)}`}
              yMax={shared ? Math.max(...values) : undefined}
              yMin={shared && m.unit === "pct" ? Math.min(...values) : undefined}
              small
              csv
              onAnnounce={announce}
            />
          ))}
        </div>
      </section>
    </>
  );
}
