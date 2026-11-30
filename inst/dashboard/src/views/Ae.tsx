import { useState } from "react";
import { Abbr } from "../components/Abbr";
import { ChartBlock } from "../components/ChartBlock";
import { DataTable, type Column } from "../components/DataTable";
import { DataWarnings } from "../components/DataWarnings";
import { InfoTip } from "../components/InfoTip";
import { Legend } from "../components/Legend";
import { aeEvents, total, type AeEvent } from "../data/events";
import { warningsFor } from "../data/issues";
import { loadParquet, useAsync } from "../data/load";
import { MEASURE } from "../data/measures";
import { placeIn } from "../data/places";
import type { AeDailyRow, TrustsRow } from "../data/schema.gen";
import { dMed, nf } from "../lib/format";
import { buildSeries, latest } from "../lib/seasons";
import { FilterBar, Pending, PlaceHeading, usePlace, usePlaceSeasons, type ViewProps } from "./common";

const AE_TABLES = ["ae_daily"];

const plural = (n: number, one: string) => `${nf.format(n)} ${one}${n === 1 ? "" : "s"}`;

function EventTable({
  caption, countLabel, events, trusts, onSort,
}: {
  caption: string;
  countLabel: string;
  events: AeEvent[];
  trusts: TrustsRow[];
  onSort: (message: string) => void;
}) {
  const nameOf = (code: string) => `${trusts.find((t) => t.trust_code === code)?.trust_name ?? code} (${code})`;
  const columns: Column<AeEvent>[] = [
    { key: "date", name: "date", label: "Date", rowHeader: true, render: (e) => dMed.format(e.date), sortValue: (e) => e.date.getTime() },
    { key: "trust", name: "trust", label: "Trust", render: (e) => nameOf(e.trust), sortValue: (e) => nameOf(e.trust) },
    { key: "region", name: "region", label: "Region", render: (e) => e.region, sortValue: (e) => e.region },
    { key: "count", name: countLabel, label: countLabel, render: (e) => nf.format(e.count), sortValue: (e) => e.count },
    { key: "season", name: "season", label: "Season", render: (e) => e.season, sortValue: (e) => e.season },
  ];
  return (
    <div className="events-table">
      <DataTable caption={caption} columns={columns} rows={events} initialSort={{ key: "date", dir: -1 }} onSort={onSort} />
    </div>
  );
}

/**
 * The A&E view. Closures are rare and serious, so they come first: this
 * season's position, then every closure in any season. Diverts are common
 * enough to chart.
 */
export function Ae(view: ViewProps) {
  const { manifest, trusts, issues, state, announce, visiblePrevious, onToggleSeason } = view;
  const { place, name } = usePlace(view);
  const { result, error } = usePlaceSeasons(view, AE_TABLES);
  // Closures from every season are listed, whatever the legend shows.
  const paths = manifest.seasons.map((s) => s.files.ae_daily?.path).filter((p): p is string => !!p);
  const all = useAsync(
    async () => (await Promise.all(paths.map((p) => loadParquet<AeDailyRow>(p)))).flat(),
    paths.join("|"),
  );
  const [showDiverts, setShowDiverts] = useState(false);

  const top = (
    <>
      <FilterBar view={view} showing="A&E closures and diverts">
        {null}
      </FilterBar>
      <PlaceHeading view={view} title="A&E">
        <Abbr text="A&E closures and diverts, as each trust reported them for the previous 24 hours." />
      </PlaceHeading>
    </>
  );
  if (!result || !all.data) {
    return (
      <>
        {top}
        <Pending error={error ?? all.error} />
      </>
    );
  }

  const { current: cur, shown, previousNames } = result;
  const where = placeIn(place, trusts);
  const visibleSeasons = [cur.season, ...visiblePrevious];
  const firstSeason = manifest.seasons[0]?.season ?? "";

  const closures = aeEvents(all.data, "ae_closures", place);
  const now = closures.filter((e) => e.season === cur.season);
  const reportedTo = latest(cur.rows, MEASURE.closures)?.date;
  const previousClosure = closures.find((e) => e.season !== cur.season);

  const diverts = aeEvents(all.data, "ae_diverts", place);
  const divertsShown = diverts.filter((e) => visibleSeasons.includes(e.season));
  const divertsNow = diverts.filter((e) => e.season === cur.season);

  const divertSummary = (() => {
    if (!reportedTo) return `No A&E divert figures were reported ${where} in ${cur.season}.`;
    const n = total(divertsNow);
    let text = `${plural(n, "A&E divert")} ${n === 1 ? "was" : "were"} reported ${where} in ${cur.season}, up to ${dMed.format(reportedTo)}.`;
    let peak: { date: Date; v: number } | null = null;
    for (const r of cur.rows) {
      const v = r.ae_diverts ?? 0;
      if (v > (peak?.v ?? 0)) peak = { date: r.date, v };
    }
    if (peak) text += ` The most on one day was ${nf.format(peak.v)}, on ${dMed.format(peak.date)}.`;
    return text;
  })();

  const warnings =
    issues &&
    warningsFor(
      issues,
      place,
      [
        { measure: MEASURE.closures, seasons: manifest.seasons.map((s) => s.season) },
        { measure: MEASURE.diverts, seasons: visibleSeasons },
      ],
      trusts,
    );

  return (
    <>
      {top}
      <DataWarnings warnings={warnings} />

      <section className={`block closures${now.length ? " has-closures" : ""}`} aria-labelledby="closures-h">
        <h3 id="closures-h">
          <Abbr text={`A&E closures, ${name}`} />
          <InfoTip measure="closures" name="A&E closures" />
        </h3>
        <p className="closures-now">
          {now.length ? (
            <>
              <span aria-hidden="true">⚠ </span>
              <Abbr text={`${plural(total(now), "A&E closure")} reported ${where} in ${cur.season}. The latest was on ${dMed.format(now[0]!.date)}.`} />
            </>
          ) : reportedTo ? (
            <Abbr text={`No A&E closures reported ${where} in ${cur.season}, up to ${dMed.format(reportedTo)}.`} />
          ) : (
            <Abbr text={`No A&E closure figures were reported ${where} in ${cur.season}.`} />
          )}
        </p>
        {closures.length ? (
          <>
            {!now.length && previousClosure && (
              <p className="summary">The most recent closure was on {dMed.format(previousClosure.date)}.</p>
            )}
            <EventTable
              caption={`Every closure since ${firstSeason}`}
              countLabel="Closures"
              events={closures}
              trusts={trusts}
              onSort={announce}
            />
          </>
        ) : (
          <p className="summary">None has been reported {where} in any season since {firstSeason}.</p>
        )}
        <p className="note">
          Each row is one trust on one day, so a closure lasting several days may have several rows. A trust that didn't
          report on a day can't show a closure for it.
        </p>
      </section>

      <ChartBlock
        heading={`A&E diverts a day, ${name}`}
        measure={MEASURE.diverts}
        series={buildSeries(cur, shown, previousNames, MEASURE.diverts, state.align)}
        summary={divertSummary}
        notes={state.align && visiblePrevious.length ? ["Previous seasons are lined up by day of the week."] : []}
        byWeekday={state.align}
        fileStem="ae_diverts"
        legend={<Legend current={cur.season} previous={previousNames} visible={visiblePrevious} onToggle={onToggleSeason} />}
        onAnnounce={announce}
      />

      <section className="block" aria-labelledby="div-h">
        <h3 id="div-h">
          <Abbr text={`Which trusts diverted, ${name}`} />
        </h3>
        <p className="summary">
          {plural(divertsShown.length, "trust-day")} with at least one divert in the seasons shown above.
        </p>
        {divertsShown.length > 0 && (
          <>
            <div className="actions">
              <button type="button" className="btn" aria-expanded={showDiverts} aria-controls="diverts-list" onClick={() => setShowDiverts(!showDiverts)}>
                {showDiverts ? "Hide list of diverts" : "List the diverts"}
              </button>
            </div>
            <div id="diverts-list" hidden={!showDiverts}>
              {showDiverts && (
                <EventTable caption="Diverts by trust and day" countLabel="Diverts" events={divertsShown} trusts={trusts} onSort={announce} />
              )}
            </div>
          </>
        )}
      </section>
    </>
  );
}
