import { Abbr } from "../components/Abbr";
import { DataWarnings } from "../components/DataWarnings";
import { warningsFor } from "../data/issues";
import { MEASURE, type MeasureKey } from "../data/measures";
import { chartKit, FilterBar, Pending, PlaceHeading, usePlace, usePlaceSeasons, type ViewProps } from "./common";

const FLU: MeasureKey[] = ["fluga", "flucc"];
const NORO_ADULT: MeasureKey[] = ["noro_adult", "noro_adult_free"];
const NORO_PAED: MeasureKey[] = ["noro_paed", "noro_paed_free"];
const RSV: MeasureKey[] = ["rsv", "rsvfree"];

/**
 * The Illness view: beds occupied by flu, beds closed for diarrhoea and
 * vomiting or norovirus and for RSV, and (from 2026-27) beds occupied by
 * COVID-19, each as a season comparison.
 */
export function Illness(view: ViewProps) {
  const { trusts, issues } = view;
  const { place, name } = usePlace(view);
  const { result, error } = usePlaceSeasons(view);

  const top = (
    <>
      <FilterBar view={view} showing="flu, D&V, RSV and COVID-19" />
      <PlaceHeading view={view} title="Illness">
        Beds occupied by patients with flu, beds closed because of diarrhoea and vomiting, norovirus or respiratory
        syncytial virus, and beds occupied by patients with COVID-19.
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
  const warnings =
    issues &&
    warningsFor(
      issues,
      place,
      (["flu", ...FLU, "noro", ...NORO_ADULT, ...NORO_PAED, ...RSV, "covid"] as MeasureKey[]).map((k) => ({ measure: MEASURE[k], seasons: visibleSeasons })),
      trusts,
    );

  return (
    <>
      {top}
      <DataWarnings warnings={warnings} />
      {main("flu", `${MEASURE.flu.label}, ${name}`)}
      <section className="block" aria-labelledby="flu-h">
        <h3 id="flu-h">
          <Abbr text={`Flu in G&A and critical care beds, ${name}`} />
        </h3>
        <p className="summary">
          The two parts of the chart above. Critical care beds are far fewer, so each chart has its own scale.
        </p>
        {legend}
        {group(FLU, false)}
      </section>
      {main("noro", `${MEASURE.noro.label}, ${name}`)}
      <section className="block" aria-labelledby="noro-h">
        <h3 id="noro-h">
          <Abbr text={`Adult and paediatric beds closed for D&V or norovirus, ${name}`} />
        </h3>
        <p className="summary">
          Beds closed, and how many of those were unoccupied: adult beds, then paediatric beds. Each pair shares one scale.
        </p>
        {legend}
        {group(NORO_ADULT, true)}
        {group(NORO_PAED, true)}
      </section>
      <section className="block" aria-labelledby="rsv-h">
        <h3 id="rsv-h">
          <Abbr text={`Children's beds closed for RSV, ${name}`} />
        </h3>
        <p className="summary">
          All paediatric beds closed, and how many of those were unoccupied. The two charts share one scale.
        </p>
        {legend}
        {group(RSV, true)}
      </section>
      {main("covid", `${MEASURE.covid.label}, ${name}`)}
    </>
  );
}
