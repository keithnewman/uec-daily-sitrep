import { useState } from "react";
import { Abbr } from "../components/Abbr";
import { ChartBlock } from "../components/ChartBlock";
import { CompositionBar } from "../components/CompositionBar";
import { DataWarnings } from "../components/DataWarnings";
import { Swatch } from "../components/LineChart";
import { warningsFor } from "../data/issues";
import { BED_TYPES, MEASURE, bedKey, isBedType, type MeasureKey } from "../data/measures";
import { isTrust, placeIn } from "../data/places";
import type { MetricName } from "../data/schema.gen";
import { dMed, nf } from "../lib/format";
import { buildSeries, latest, type Series } from "../lib/seasons";
import { chartNotes, summarise } from "../lib/summary";
import { chartKit, fileStemOf, FilterBar, Pending, PlaceHeading, usePlace, usePlaceSeasons, type ViewProps } from "./common";

const LONG_STAY: MeasureKey[] = ["ls7", "ls14", "ls21"];

/**
 * The Beds view: occupancy, open, occupied, spare and void beds for one bed
 * type (G&A, adult, paediatric, critical care, paediatric intensive care or
 * neonatal cots), core and escalation beds, and long-stay patients.
 */
export function Beds(view: ViewProps) {
  const { trusts, issues, state, update, announce } = view;
  const { place, name } = usePlace(view);
  const { result, error } = usePlaceSeasons(view);
  const [zero, setZero] = useState(false);
  const type = BED_TYPES.find((b) => b.id === state.beds) ?? BED_TYPES[0]!;
  const what = `${type.label} ${type.unit}`;

  const top = (
    <>
      <FilterBar view={view} showing={what}>
        <div className="field">
          <label htmlFor="bedtype">Bed type</label>
          <select
            id="bedtype"
            value={type.id}
            onChange={(e) => {
              const id = e.target.value;
              if (!isBedType(id)) return;
              const b = BED_TYPES.find((t) => t.id === id)!;
              update({ beds: id });
              announce(`Showing ${b.label} ${b.unit} for ${name}.`);
            }}
          >
            {BED_TYPES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id === "ga" ? "G&A (all)" : b.label}
              </option>
            ))}
          </select>
        </div>
      </FilterBar>
      <PlaceHeading view={view} title="Beds">
        <Abbr text={`${what[0]!.toUpperCase()}${what.slice(1)}: how full they are, how many are open and spare, and long-stay patients.`} />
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

  const { main, group, legend, visibleSeasons } = chartKit(view, place, result);
  const { current: cur, shown, previousNames } = result;
  const openKey = bedKey(type.id, "open");
  const occKey = bedKey(type.id, "occ");
  const others: MeasureKey[] = [bedKey(type.id, "spare"), ...(type.hasVoid ? [bedKey(type.id, "void")] : [])];
  const core: MeasureKey[] = type.id === "ga" ? ["core", "esc"] : type.id === "adult" ? ["adult_core", "adult_esc"] : [];
  const occupancy = bedKey(type.id, "occupancy");
  const Unit = type.unit === "cots" ? "Cots" : "Beds";

  /** One measure's series, named for a chart of several: "Open", "Open 2024-25". */
  const named = (k: MeasureKey, name: string, cls: string, band?: Series["band"]): Series[] =>
    buildSeries(cur, shown, previousNames, MEASURE[k], state.align).map((x) => ({
      ...x,
      label: x.k === 0 ? name : `${name} ${x.season}`,
      ...(x.k === 0 ? { cls, band } : {}),
    }));
  const bySeason = (lists: Series[][]) => {
    const seasons = [...new Set(lists.flatMap((l) => l.map((x) => x.season)))];
    return seasons.flatMap((season) => lists.flatMap((l) => l.filter((x) => x.season === season)));
  };

  // The latest day's make-up of the open beds.
  const last = latest(cur.rows, MEASURE[openKey]);
  const col = (c: string) => (last?.row[c as MetricName] ?? null) as number | null;
  const lastOpen = last?.v ?? 0;
  const lastOcc = col(`${type.prefix}occupied`);
  const lastVoid = type.hasVoid ? col(`${type.prefix}void`) : null;
  const coreCols = type.id === "ga" ? ["ga_total_core_beds_open", "ga_total_escalation_beds_open"] : type.id === "adult" ? ["ga_adult_core_beds_open", "ga_adult_escalation_beds_open"] : null;
  const lastCore = coreCols ? col(coreCols[0]!) : null;
  const lastEsc = coreCols ? col(coreCols[1]!) : null;
  const freeRaw = lastOcc == null ? null : lastOpen - lastOcc - (lastVoid ?? 0);
  const otherRaw = lastCore == null || lastEsc == null ? null : lastOpen - lastCore - lastEsc;
  const freeName = type.hasVoid ? "Free" : "Spare";

  const lines = bySeason([named(openKey, "Open", "s-total"), named(occKey, "Occupied", "s-cur")]);
  const stays = bySeason([
    named("ls7", "7+ days", "s-cat3", { lower: (r) => r.long_stay_14_days ?? null }),
    named("ls14", "14+ days", "s-cat1", { lower: (r) => r.long_stay_21_days ?? null }),
    named("ls21", "21+ days", "s-cat2", { lower: () => 0 }),
  ]);
  const lastStay = latest(cur.rows, MEASURE.ls7);
  const keys = (items: { name: string; cls: string; band?: boolean }[]) => (
    <ul className="measure-keys" aria-hidden="true">
      {items.map((i) => (
        <li key={i.name}>
          {i.band ? <span className={`comp-sw f-${i.cls.slice(2)}`} /> : <Swatch s={{ k: 0, slot: -1, cls: i.cls }} />}
          {i.name}
        </li>
      ))}
    </ul>
  );

  const warnings =
    issues &&
    warningsFor(
      issues,
      place,
      [occupancy, openKey, occKey, ...others, ...core, ...LONG_STAY].map((k) => ({ measure: MEASURE[k], seasons: visibleSeasons })),
      trusts,
    );

  return (
    <>
      {top}
      <DataWarnings warnings={warnings} />
      {main(occupancy, `${MEASURE[occupancy].label}, ${name}`)}
      <section className="block" aria-labelledby="counts-h">
        <h3 id="counts-h">
          <Abbr text={`${what[0]!.toUpperCase()}${what.slice(1)} open, ${name}`} />
        </h3>
        {last && lastOcc != null ? (
          <div className="comp-pair">
            <CompositionBar
              heading={`How the open ${type.unit} were used, ${dMed.format(last.date)}`}
              parts={[
                { name: "Occupied", value: lastOcc, fill: "f-cat1" },
                ...(type.hasVoid ? [{ name: "Void", value: lastVoid ?? 0, fill: "f-cat2" }] : []),
                { name: freeName, value: Math.max(0, freeRaw ?? 0), fill: "f-cat3" },
              ]}
              total={lastOpen}
              totalName={`Open ${type.unit}`}
              note={
                (type.hasVoid
                  ? `Void ${type.unit} are open but can't take non-COVID admissions. Free ${type.unit} are open, unoccupied and not void.`
                  : `Spare ${type.unit} are open but not occupied.`) +
                ((freeRaw ?? 0) < 0 ? ` On this day the ${type.unit} reported occupied${type.hasVoid ? " and void" : ""} were more than those open, so ${freeName.toLowerCase()} shows as 0.` : "")
              }
            />
            {lastCore != null && lastEsc != null && (
              <CompositionBar
                heading={`What kind of beds were open, ${dMed.format(last.date)}`}
                parts={[
                  { name: "Core", value: lastCore, fill: "f-kind2" },
                  { name: "Escalation", value: lastEsc, fill: "f-kind1" },
                  { name: "Other / unexplained", value: Math.max(0, otherRaw ?? 0), fill: "f-other" },
                ]}
                total={lastOpen}
                totalName="Open beds"
                note={
                  (otherRaw ?? 0) > 0
                    ? "Core and escalation beds don't add up to the open beds. The workbook doesn't say why; the difference is shown as other / unexplained."
                    : (otherRaw ?? 0) < 0
                      ? "Core and escalation beds add up to more than the open beds on this day, so other / unexplained shows as 0."
                      : "Core beds are a trust's usual bed base; escalation beds are opened on top of it to meet demand."
                }
              />
            )}
          </div>
        ) : (
          <p className="note">No figures reported for these {type.unit}.</p>
        )}
        <ChartBlock
          heading={`${Unit} open and occupied, ${name}`}
          measure={MEASURE[openKey]}
          series={lines}
          summary={summarise({ m: MEASURE[occupancy], current: cur, previous: result.lastYear, placeIn: placeIn(place, trusts), byWeekday: state.align })}
          notes={[
            zero
              ? "The y axis starts at zero, so the gap between the lines is thin. The spare chart below shows it at a readable scale."
              : "The y axis doesn't start at zero, so the gap between the lines can be read.",
            ...chartNotes({ m: MEASURE[openKey], currentRows: cur.rows, visibleSeasons, byWeekday: state.align, isTrust: isTrust(place), mergers: [] }),
          ]}
          byWeekday={state.align}
          fileStem={`${openKey}_${occKey}_${fileStemOf(place)}`}
          legend={
            <>
              {legend}
              {keys([{ name: "Open", cls: "s-total" }, { name: "Occupied", cls: "s-cur" }])}
            </>
          }
          multi
          zero={zero}
          shadeCurrent
          controls={
            <label className="check">
              <input
                type="checkbox"
                checked={zero}
                onChange={(e) => {
                  setZero(e.target.checked);
                  announce(e.target.checked ? "Y axis starts at zero." : "Y axis fitted to the figures.");
                }}
              />
              Start y axis at zero
            </label>
          }
          onAnnounce={announce}
        />
        <p className="summary">
          {type.hasVoid
            ? `Spare ${type.unit} (open but not occupied, so free plus void) and void ${type.unit}, each on its own scale.`
            : `Spare ${type.unit}: open but not occupied.`}
        </p>
        {group(others, false)}
      </section>
      {core.length > 0 && (
        <section className="block" aria-labelledby="core-h">
          <h3 id="core-h">
            <Abbr text={`${type.label} core and escalation beds, ${name}`} />
          </h3>
          <p className="summary">
            Core beds are a trust's usual bed base; escalation beds are opened on top of it to meet demand. Published since
            2023-24. Each chart has its own scale.
          </p>
          {legend}
          {group(core, false)}
        </section>
      )}
      <ChartBlock
        heading={`Patients by length of stay, ${name}`}
        measure={MEASURE.ls7}
        series={stays}
        summary={
          lastStay
            ? `On ${dMed.format(lastStay.date)}, ${nf.format(lastStay.v)} beds were occupied by patients with a length of stay of 7 days or more ${placeIn(place, trusts)}, ${nf.format(lastStay.row.long_stay_14_days ?? 0)} of 14 days or more and ${nf.format(lastStay.row.long_stay_21_days ?? 0)} of 21 days or more.`
            : `No length of stay figures were reported ${placeIn(place, trusts)} in ${cur.season}.`
        }
        notes={[
          "Each figure includes the longer stays, so the bands are nested: the top of each band is the published figure. Previous seasons are grey dashed lines.",
          ...(isTrust(place) ? ["Days this trust didn't report show as gaps, not zeros."] : []),
        ]}
        byWeekday={state.align}
        fileStem={`long_stay_${fileStemOf(place)}`}
        legend={
          <>
            {legend}
            {keys([
              { name: "7 days or more", cls: "s-cat3", band: true },
              { name: "14 days or more", cls: "s-cat1", band: true },
              { name: "21 days or more", cls: "s-cat2", band: true },
            ])}
          </>
        }
        multi
        onAnnounce={announce}
      />
    </>
  );
}
