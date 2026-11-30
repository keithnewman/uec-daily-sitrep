// A&E closures and diverts as events: the trust-days that reported any.
import { isRegion, isTrust, type Place } from "./places";
import type { AeDailyRow } from "./schema.gen";

export interface AeEvent {
  season: string;
  date: Date;
  trust: string;
  region: string;
  count: number;
}

/** The area's trust-days with at least one closure or divert, most recent first. */
export function aeEvents(
  rows: readonly AeDailyRow[],
  metric: "ae_closures" | "ae_diverts",
  place: Place,
): AeEvent[] {
  return rows
    .filter((r) =>
      isTrust(place) ? r.trust_code === place : isRegion(place) ? r.region === place.slice(2) : true,
    )
    .filter((r) => (r[metric] ?? 0) > 0)
    .map((r) => ({
      season: r.season,
      date: r.date,
      trust: r.trust_code,
      region: r.region ?? "",
      count: r[metric] as number,
    }))
    .sort((a, b) => b.date.getTime() - a.date.getTime() || a.trust.localeCompare(b.trust));
}

export const total = (events: readonly AeEvent[]) => events.reduce((n, e) => n + e.count, 0);
