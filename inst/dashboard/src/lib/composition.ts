// The make-up of one day's open beds, for the Beds view's composition bars.
import type { BedTypeInfo } from "../data/measures";
import type { DayRow } from "../data/places";
import type { MetricName } from "../data/schema.gen";

export interface Part {
  name: string;
  value: number;
  /** Fill class: f-cat1 to f-cat3, f-kind1, f-kind2 or f-other (grey hatch). */
  fill: string;
}

export interface Composition {
  parts: Part[];
  total: number;
  note: string;
}

/**
 * How a day's open beds of one type were used (occupied / void / free, or
 * occupied / spare where no void beds are published), and, for the types that
 * publish them, what kind they were (core / escalation / other). A remainder
 * below zero (more beds reported occupied, or core plus escalation, than open)
 * shows as 0, and the note says so.
 *
 * `use` is null when the day has no open or occupied figure; `kind` is null
 * for a type without core and escalation beds, or a day without them.
 */
export function openBedParts(type: BedTypeInfo, row: DayRow): { use: Composition | null; kind: Composition | null } {
  const col = (c: string) => (row[c as MetricName] ?? null) as number | null;
  const open = col(`${type.prefix}open`);
  const occupied = col(`${type.prefix}occupied`);
  if (open == null || occupied == null) return { use: null, kind: null };

  const unit = type.unit;
  const voids = type.hasVoid ? col(`${type.prefix}void`) : null;
  const free = open - occupied - (voids ?? 0);
  const freeName = type.hasVoid ? "Free" : "Spare";
  const use: Composition = {
    parts: [
      { name: "Occupied", value: occupied, fill: "f-cat1" },
      ...(type.hasVoid ? [{ name: "Void", value: voids ?? 0, fill: "f-cat2" }] : []),
      { name: freeName, value: Math.max(0, free), fill: "f-cat3" },
    ],
    total: open,
    note:
      (type.hasVoid
        ? `Void ${unit} are open but can't take non-COVID admissions. Free ${unit} are open, unoccupied and not void.`
        : `Spare ${unit} are open but not occupied.`) +
      (free < 0
        ? ` On this day the ${unit} reported occupied${type.hasVoid ? " and void" : ""} were more than those open, so ${freeName.toLowerCase()} shows as 0.`
        : ""),
  };

  const stem = type.prefix.replace(/beds_$/, "");
  const core = type.hasCore ? col(`${stem}core_beds_open`) : null;
  const esc = type.hasCore ? col(`${stem}escalation_beds_open`) : null;
  if (core == null || esc == null) return { use, kind: null };
  const other = open - core - esc;
  const kind: Composition = {
    parts: [
      { name: "Core", value: core, fill: "f-kind2" },
      { name: "Escalation", value: esc, fill: "f-kind1" },
      { name: "Other / unexplained", value: Math.max(0, other), fill: "f-other" },
    ],
    total: open,
    note:
      other > 0
        ? "Core and escalation beds don't add up to the open beds. The workbook doesn't say why; the difference is shown as other / unexplained."
        : other < 0
          ? "Core and escalation beds add up to more than the open beds on this day, so other / unexplained shows as 0."
          : "Core beds are a trust's usual bed base; escalation beds are opened on top of it to meet demand.",
  };
  return { use, kind };
}
