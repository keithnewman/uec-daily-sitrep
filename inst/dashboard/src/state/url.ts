// What the page shows lives in the URL, so any view can be bookmarked and
// shared, and Back/Forward work. The view is the first part of the path and the
// other settings are in the query string. Examples, below the site's base path:
//   ?place=RH8&measure=flu&seasons=2025-26,2024-25&align=0   (the overview, seasons lined up by date)
//   beds/?place=RH8&beds=cc
// Links from before views had paths (`?view=beds&...`) still work.
// Some parameters belong to one view: `beds` (Beds), and `compare`, `areas`,
// `scale` and `season` (Regions and trusts).
import { useCallback, useEffect, useRef, useState } from "react";
import { isBedType, isOverviewMeasure, type BedType, type MeasureKey } from "../data/measures";
import { ENGLAND, type Place } from "../data/places";
import { DEFAULT_VIEW, VIEWS, type View } from "./views";

export { VIEWS, type View };

export interface UrlState {
  view: View;
  place: Place;
  measure: MeasureKey;
  /** Seasons shown, from the URL; null means the default (current and previous). */
  seasons: string[] | null;
  /** Line previous seasons up by day of the week (the default) instead of by date: `align=0` turns it off. */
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

const isView = (v: string | null | undefined): v is View => VIEWS.includes(v as View);

/** The site's base path (Vite's `base`), always ending in "/". */
const base = () => import.meta.env.BASE_URL.replace(/\/?$/, "/");

/** The view named by the path's first segment below the base, if any. */
function viewFromPath(pathname: string): View | null {
  const b = base();
  const rest = pathname.startsWith(b) ? pathname.slice(b.length) : pathname.replace(/^\//, "");
  const first = rest.split("/")[0];
  return isView(first) ? first : null;
}

/**
 * The state in a URL. `url` is a location (or anything with its `pathname`
 * and `search`), or a string relative to the site's base, such as
 * `"beds/?place=RH8"` or `"?view=beds"`.
 */
export function readUrl(url: string | Pick<Location, "pathname" | "search"> = window.location): UrlState {
  const loc = typeof url === "string" ? new URL(url, `http://x${base()}`) : url;
  const q = new URLSearchParams(loc.search);
  const view = viewFromPath(loc.pathname) ?? q.get("view");
  const measure = q.get("measure");
  const beds = q.get("beds");
  return {
    view: isView(view) ? view : DEFAULT_VIEW,
    place: q.get("place") || ENGLAND,
    measure: isOverviewMeasure(measure) ? measure : "occupancy",
    seasons: list(q.get("seasons")),
    align: q.get("align") !== "0",
    beds: isBedType(beds) ? beds : "ga",
    compare: q.get("compare")?.startsWith("R:") ? (q.get("compare") as string) : "regions",
    areas: q.get("areas") == null ? null : (list(q.get("areas")) ?? []),
    scale: q.get("scale") === "own" ? "own" : "shared",
    season: /^\d{4}-\d{2}$/.test(q.get("season") ?? "") ? q.get("season") : null,
  };
}

/** The path of a view, with no settings: the base for the default view, else `<base><view>/`. */
export const viewHref = (view: View) => `${base()}${view === DEFAULT_VIEW ? "" : `${view}/`}`;

/** The URL of a state: the view's path below the base, then the settings that differ from their defaults. */
export function toHref(s: UrlState): string {
  const q = new URLSearchParams();
  if (s.place !== ENGLAND) q.set("place", s.place);
  if (s.measure !== "occupancy") q.set("measure", s.measure);
  if (s.seasons) q.set("seasons", s.seasons.join(","));
  if (!s.align) q.set("align", "0");
  if (s.beds !== "ga") q.set("beds", s.beds);
  if (s.compare !== "regions") q.set("compare", s.compare);
  if (s.areas) q.set("areas", s.areas.join(","));
  if (s.scale !== "shared") q.set("scale", s.scale);
  if (s.season) q.set("season", s.season);
  const search = q.toString();
  return `${viewHref(s.view)}${search ? `?${search}` : ""}`;
}

function writeHistory(url: string, push: boolean) {
  try {
    if (push) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  } catch {
    // Some sandboxed previews forbid history changes; the page still works.
  }
}

/**
 * The URL state, and a function to change it.
 *
 * React note: `useState` holds the current state; calling `update` stores a
 * new one and React re-renders everything that reads it. A `useRef` holds the
 * latest state too, without causing re-renders, so `update` can write the URL
 * once per change. Changing the view or the place adds a browser history
 * entry (`push`); other changes replace the current one. An old-style URL
 * (`?view=beds`) is rewritten in the current form when the page opens.
 */
export function useUrlState(): [UrlState, (patch: Partial<UrlState>, push?: boolean) => void] {
  const [state, setState] = useState<UrlState>(() => readUrl());
  const ref = useRef(state);

  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const href = toHref(ref.current);
    if (pathname + search !== href) writeHistory(href + hash, false);
  }, []);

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
    writeHistory(toHref(next), push);
    setState(next);
  }, []);

  return [state, update];
}
