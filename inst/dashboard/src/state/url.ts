// What the page shows lives in the query string, so any view can be bookmarked
// and shared, and Back/Forward work. Example:
//   ?view=overview&place=RH8&measure=occupancy&seasons=2025-26,2024-25&align=1
import { useCallback, useEffect, useRef, useState } from "react";
import { isOverviewMeasure, type MeasureKey } from "../data/measures";
import { ENGLAND, type Place } from "../data/places";

export const VIEWS = ["overview", "ae", "beds", "illness", "regions", "about"] as const;
export type View = (typeof VIEWS)[number];

export interface UrlState {
  view: View;
  place: Place;
  measure: MeasureKey;
  /** Seasons shown, from the URL; null means the default (current and previous). */
  seasons: string[] | null;
  /** Line previous seasons up by day of the week instead of by date. */
  align: boolean;
}

export function readUrl(search: string = window.location.search): UrlState {
  const q = new URLSearchParams(search);
  const view = q.get("view");
  const measure = q.get("measure");
  const seasons = q.get("seasons");
  return {
    view: VIEWS.includes(view as View) ? (view as View) : "overview",
    place: q.get("place") || ENGLAND,
    measure: isOverviewMeasure(measure) ? measure : "occupancy",
    seasons: seasons ? seasons.split(",").filter(Boolean) : null,
    align: q.get("align") === "1",
  };
}

export function toSearch(s: UrlState): string {
  const q = new URLSearchParams({ view: s.view });
  if (s.place !== ENGLAND) q.set("place", s.place);
  if (s.measure !== "occupancy") q.set("measure", s.measure);
  if (s.seasons) q.set("seasons", s.seasons.join(","));
  if (s.align) q.set("align", "1");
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
