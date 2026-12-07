import { ChartBlock } from "../components/ChartBlock";
import { DataWarnings } from "../components/DataWarnings";
import { HeadlineFigure, figureDeltas, type HeadlineFigureProps } from "../components/HeadlineFigure";
import { Legend } from "../components/Legend";
import { SAME_WEEK, SameWeek } from "../components/SameWeek";
import { warningsFor } from "../data/issues";
import { HEADLINE, MEASURE, OVERVIEW_MENU, SMALL_MULTIPLES, type MeasureKey } from "../data/measures";
import { ENGLAND, isRegion, isTrust, placeIn, type DayRow } from "../data/places";
import { dLong, dMed, weekLabel } from "../lib/format";
import { buildSeries, sameWeekdayYearsEarlier, valueOn } from "../lib/seasons";
import { chartNotes, summarise } from "../lib/summary";
import { viewHref } from "../state/url";
import { FilterBar, Pending, fileStemOf, mergersInto, usePlace, usePlaceSeasons, type ViewProps } from "./common";

const DAY = 864e5;

export function Overview(view: ViewProps) {
  const { manifest, trusts, issues, state, update, announce, visiblePrevious, onToggleSeason } = view;
  const current = manifest.seasons[manifest.seasons.length - 1];
  const { place, name } = usePlace(view);
  const { result, error } = usePlaceSeasons(view);

  if (!current) return <p>No seasons have been published yet.</p>;

  const where = placeIn(place, trusts);
  const m = MEASURE[state.measure];

  const filterBar = (
    <FilterBar view={view} showing={m.label}>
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
          {OVERVIEW_MENU.map((k) => (
            <option key={k} value={k}>
              {MEASURE[k].label}
            </option>
          ))}
        </select>
      </div>
    </FilterBar>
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
        , {current.season} season. Figures are as published.
      </p>
    </div>
  );

  if (!result) {
    return (
      <>
        {filterBar}
        {heading}
        <Pending error={error} />
      </>
    );
  }

  const { current: cur, lastYear: ly, shown: shownPrevious, previousNames: prevNames } = result;
  const visibleSeasons = [current.season, ...visiblePrevious];
  const mergers = mergersInto(place, trusts);
  // The same-week table: this season, last season (always loaded) and any others shown.
  const weekSeasons = [cur, ...(ly ? [ly] : []), ...shownPrevious.filter((s) => s.season !== ly?.season)];

  const lastRow = cur.rows[cur.rows.length - 1] as DayRow;
  const weekDate = new Date(lastRow.date.getTime() - 7 * DAY);
  const yearDate = sameWeekdayYearsEarlier(lastRow.date);
  const weekDates = weekSeasons.flatMap((s) => {
    const end = sameWeekdayYearsEarlier(lastRow.date, current.year_end - s.yearEnd).getTime();
    return [0, 1, 2, 3, 4, 5, 6].map((i) => new Date(end - i * DAY));
  });
  const figures: HeadlineFigureProps[] = HEADLINE.map((k) => ({
    measure: MEASURE[k],
    row: lastRow,
    weekBefore: valueOn(cur.rows, weekDate, MEASURE[k]),
    yearBefore: ly ? valueOn(ly.rows, yearDate, MEASURE[k]) : null,
  }));
  const anyWeek = figures.some((f) => figureDeltas(f).week);
  const anyYear = figures.some((f) => figureDeltas(f).year);

  // Everything on the page: each measure over the seasons shown, and the
  // headline measures' single year-earlier day from last season.
  const warnings =
    issues &&
    warningsFor(
      issues,
      place,
      [
        ...[m.key, ...SMALL_MULTIPLES].map((k) => ({ measure: MEASURE[k], seasons: visibleSeasons })),
        ...HEADLINE.map((k) => ({ measure: MEASURE[k], seasons: [current.season], dates: [yearDate] })),
        ...SAME_WEEK.map((k) => ({ measure: MEASURE[k], seasons: [], dates: weekDates })),
      ],
      trusts,
    );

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
        summary={summarise({ m: mm, current: cur, previous: ly, placeIn: where })}
        notes={small ? [] : chartNotes({ m: mm, currentRows: cur.rows, visibleSeasons, byWeekday: state.align, isTrust: isTrust(place), mergers })}
        byWeekday={state.align}
        fileStem={`${key}_${fileStemOf(place)}`}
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
      <DataWarnings warnings={warnings} />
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
          Latest figures: {dLong.format(lastRow.date)} ({weekLabel(lastRow.date)}).{" "}
          {anyWeek && <>A week earlier: {dLong.format(weekDate)}. </>}
          {anyYear && <>A year earlier: {dLong.format(yearDate)} ({weekLabel(yearDate)}, the same day of the week). </>}
          Arrows show direction only; they don't mean better or worse.{" "}
          <a href={`${viewHref("about")}#comparisons`}>How seasons are compared</a>.
        </p>
      </section>
      {block(m.key, false, `${m.label}, ${name}`)}
      <SameWeek seasons={weekSeasons} currentYearEnd={current.year_end} end={lastRow.date} placeIn={where} onSort={announce} />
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
