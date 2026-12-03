// What the page shows lives in the query string, so any view can be bookmarked
// and shared, and Back/Forward work. Example:
//   ?view=overview&place=RH8&measure=occupancy&seasons=2025-26,2024-25&align=1
// Some parameters belong to one view: `beds` (Beds), and `compare`, `areas`,
// `scale` and `season` (Regions and trusts).
import { useCallback, useEffect, useRef, useState } from "react";
import { isBedType, isOverviewMeasure, type BedType, type MeasureKey } from "../data/measures";
import { ENGLAND, type Place } from "../data/places";

export const VIEWS = ["overview", "ae", "beds", "illness", "staff", "regions", "about"] as const;
export type View = (typeof VIEWS)[number];

export interface UrlState {
  view: View;
  place: Place;
  measure: MeasureKey;
  /** Seasons shown, from the URL; null means the default (current and previous). */
  seasons: string[] | null;
  /** Line previous seasons up by day of the week instead of by date. */
  align: boolean;
  /** The Beds view's bed type. */
  beds: BedType;
  /** Regions and trusts: "regions", or a region place ("R:London") for its trusts. */
  compare: string;
  /** Regions and trusts: the areas charted; null means all of them. */
  areas: string[] | null;
  /** Regions and trusts: one y scale for every chart, or one each. */
  scale: "shared" | "own";
  /** Regions and trusts: the season of the chart comparing areas; null means the current one. */
  season: string | null;
}

const list = (v: string | null) => (v ? v.split(",").filter(Boolean) : null);

export function readUrl(search: string = window.location.search): UrlState {
  const q = new URLSearchParams(search);
  const view = q.get("view");
  const measure = q.get("measure");
  const beds = q.get("beds");
  return {
    view: VIEWS.includes(view as View) ? (view as View) : "overview",
    place: q.get("place") || ENGLAND,
    measure: isOverviewMeasure(measure) ? measure : "occupancy",
    seasons: list(q.get("seasons")),
    align: q.get("align") === "1",
    beds: isBedType(beds) ? beds : "ga",
    compare: q.get("compare")?.startsWith("R:") ? (q.get("compare") as string) : "regions",
    areas: q.get("areas") == null ? null : (list(q.get("areas")) ?? []),
    scale: q.get("scale") === "own" ? "own" : "shared",
    season: /^\d{4}-\d{2}$/.test(q.get("season") ?? "") ? q.get("season") : null,
  };
}

export function toSearch(s: UrlState): string {
  const q = new URLSearchParams({ view: s.view });
  if (s.place !== ENGLAND) q.set("place", s.place);
  if (s.measure !== "occupancy") q.set("measure", s.measure);
  if (s.seasons) q.set("seasons", s.seasons.join(","));
  if (s.align) q.set("align", "1");
  if (s.beds !== "ga") q.set("beds", s.beds);
  if (s.compare !== "regions") q.set("compare", s.compare);
  if (s.areas) q.set("areas", s.areas.join(","));
  if (s.scale !== "shared") q.set("scale", s.scale);
  if (s.season) q.set("season", s.season);
  return `?${q.toString()}`;
}

/**
 * The URL state, and a function to change it.
 *
 * React note: `useState` holds the current state; calling `update` stores a
 * new one and React re-renders everything that reads it. A `useRef` holds the
 * latest state too, without causing re-renders, so `update` can write the URL
 * once per change. Changing the view or the place adds a browser history
 * entry (`push`); other changes replace the current one.
 */
export function useUrlState(): [UrlState, (patch: Partial<UrlState>, push?: boolean) => void] {
  const [state, setState] = useState<UrlState>(() => readUrl());
  const ref = useRef(state);

  useEffect(() => {
    const onPop = () => {
      ref.current = readUrl();
      setState(ref.current);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const update = useCallback((patch: Partial<UrlState>, push = false) => {
    const next = { ...ref.current, ...patch };
    ref.current = next;
    const url = toSearch(next);
    try {
      if (push) window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    } catch {
      // Some sandboxed previews forbid history changes; the page still works.
    }
    setState(next);
  }, []);

  return [state, update];
}
