import { DataWarnings } from "../components/DataWarnings";
import { warningsFor } from "../data/issues";
import { MEASURE } from "../data/measures";
import { chartKit, FilterBar, Pending, PlaceHeading, usePlace, usePlaceSeasons, type ViewProps } from "./common";

/** Trusts' staff figures are in their own gold table. */
const STAFF_TABLES = ["staff_daily"];

/**
 * The Staff view: staff absent through sickness or self-isolation, as a
 * season comparison. NHS England has published this since 2026-27.
 */
export function Staff(view: ViewProps) {
  const { trusts, issues } = view;
  const { place, name } = usePlace(view);
  const { result, error } = usePlaceSeasons(view, STAFF_TABLES);

  const top = (
    <>
      <FilterBar view={view} showing="staff absences" />
      <PlaceHeading view={view} title="Staff">
        Staff absent from work through sickness or self-isolation, at acute trusts. Published since the 2026-27 season,
        so earlier seasons have no figures.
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

  const { main, visibleSeasons } = chartKit(view, place, result);
  const warnings = issues && warningsFor(issues, place, [{ measure: MEASURE.absences, seasons: visibleSeasons }], trusts);

  return (
    <>
      {top}
      <DataWarnings warnings={warnings} />
      {main("absences", `${MEASURE.absences.label}, ${name}`)}
    </>
  );
}
