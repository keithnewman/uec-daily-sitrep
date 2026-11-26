import { Abbr } from "../components/Abbr";
import { ChartBlock } from "../components/ChartBlock";
import { DataWarnings } from "../components/DataWarnings";
import { Legend } from "../components/Legend";
import { warningsFor } from "../data/issues";
import { MEASURE, type MeasureKey } from "../data/measures";
import { isRegion, placeIn } from "../data/places";
import { buildSeries } from "../lib/seasons";
import { chartNotes, summarise } from "../lib/summary";
import { FilterBar, Pending, PlaceHeading, usePlace, usePlaceSeasons, type ViewProps } from "./common";

const LONG_STAY: MeasureKey[] = ["ls7", "ls14", "ls21"];
const RSV: MeasureKey[] = ["rsv", "rsvfree"];

const TO_COME = [
  "G&A beds open, occupied and void: total, adult and paediatric",
  "Core and escalation beds since 2023-24",
  "Adult critical care, paediatric intensive care and neonatal cots: occupancy and spare capacity",
];

/** The Beds view: long-stay patients and RSV bed closures so far. */
export function Beds(view: ViewProps) {
  const { trusts, issues, state, announce, visiblePrevious, onToggleSeason } = view;
  const { place, name } = usePlace(view);
  const { result, error } = usePlaceSeasons(view);

  const top = (
    <>
      <FilterBar view={view} showing="beds">
        {null}
      </FilterBar>
      <PlaceHeading view={view} title="Beds">
        Long-stay patients, and children's beds closed because of respiratory syncytial virus.
      </PlaceHeading>
    </>
  );
  if (!result) {
    return (
      <>
        {top}
        <Pending error={error} />
      </>
    );
  }

  const { current: cur, lastYear: ly, shown, previousNames } = result;
  const visibleSeasons = [cur.season, ...visiblePrevious];
  const fileName = (isRegion(place) ? place.slice(2) : place).replace(/\W+/g, "_").toLowerCase();
  const legend = <Legend current={cur.season} previous={previousNames} visible={visiblePrevious} onToggle={onToggleSeason} />;

  /** Charts side by side, on one y scale so their heights can be compared. */
  const group = (keys: MeasureKey[]) => {
    const charts = keys.map((k) => ({ k, series: buildSeries(cur, shown, previousNames, MEASURE[k], state.align) }));
    const values = charts.flatMap((c) => c.series.flatMap((s) => s.points.map((p) => p.v ?? 0)));
    const yMax = Math.max(0, ...values);
    return (
      <div className="side-by-side">
        {charts.map(({ k, series }) => (
          <ChartBlock
            key={k}
            heading={MEASURE[k].label}
            measure={MEASURE[k]}
            series={series}
            summary={summarise({ m: MEASURE[k], current: cur, previous: ly, placeIn: placeIn(place, trusts), byWeekday: state.align })}
            notes={chartNotes({ m: MEASURE[k], currentRows: cur.rows, visibleSeasons, byWeekday: false, isTrust: false, mergers: [] })}
            byWeekday={state.align}
            fileStem={`${k}_${fileName}`}
            yMax={yMax}
            small
            csv
            onAnnounce={announce}
          />
        ))}
      </div>
    );
  };

  const warnings =
    issues &&
    warningsFor(issues, place, [...LONG_STAY, ...RSV].map((k) => ({ measure: MEASURE[k], seasons: visibleSeasons })), trusts);

  return (
    <>
      {top}
      <DataWarnings warnings={warnings} />
      <section className="block" aria-labelledby="ls-h">
        <h3 id="ls-h">Patients by length of stay, {name}</h3>
        <p className="summary">
          Each figure includes the longer stays: 7 days or more includes those at 14 and 21 days or more. The three charts
          share one scale.
        </p>
        {legend}
        {group(LONG_STAY)}
      </section>
      <section className="block" aria-labelledby="rsv-h">
        <h3 id="rsv-h">
          <Abbr text={`Children's beds closed for RSV, ${name}`} />
        </h3>
        <p className="summary">
          All paediatric beds closed, and how many of those were unoccupied. The two charts share one scale.
        </p>
        {legend}
        {group(RSV)}
      </section>
      <div className="stub">
        <strong>Still to come on this page</strong>
        <ul>
          {TO_COME.map((i) => (
            <li key={i}>
              <Abbr text={i} />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
