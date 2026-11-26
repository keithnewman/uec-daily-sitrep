import type { Measure } from "../data/measures";
import type { DayRow } from "../data/places";
import { delta, fmt, type Delta } from "../lib/format";
import { Abbr } from "./Abbr";
import { InfoTip } from "./InfoTip";

export interface HeadlineFigureProps {
  measure: Measure;
  row: DayRow;
  weekBefore: number | null;
  yearBefore: number | null;
}

/** The week and year changes a figure shows; a missing comparison is null. */
export function figureDeltas(p: HeadlineFigureProps): { week: Delta | null; year: Delta | null } {
  const v = p.measure.get(p.row);
  return { week: delta(p.measure, v, p.weekBefore), year: delta(p.measure, v, p.yearBefore) };
}

/**
 * One headline figure: the latest value, its label and definition, and its
 * change on a week and a year earlier. A comparison with no figure (e.g. in a
 * season's first week) is left out entirely rather than labelled.
 */
export function HeadlineFigure(props: HeadlineFigureProps) {
  const { measure, row } = props;
  const { week, year } = figureDeltas(props);
  const detail = measure.detail?.(row);
  return (
    <div className="tile">
      <dt>
        <Abbr text={measure.tile} />
        <InfoTip measure={measure.key} name={measure.tile} />
      </dt>
      <dd className="big">{fmt(measure, measure.get(row))}</dd>
      {detail && <dd className="sub-v">{detail}</dd>}
      {week && (
        <dd className="delta">
          <b aria-hidden="true">{week.glyph}</b> {week.text} on a week earlier
        </dd>
      )}
      {year && (
        <dd className="delta delta-year">
          <b aria-hidden="true">{year.glyph}</b> {year.text} on a year earlier
        </dd>
      )}
    </div>
  );
}
