import { useEffect, useRef } from "react";
import { Shell } from "./components/Shell";
import { loadManifest, loadParquet, useAsync } from "./data/load";
import type { TrustsRow, ValidationIssuesRow } from "./data/schema.gen";
import { useAnnounce } from "./state/live";
import { useUrlState, type View } from "./state/url";
import { dMed } from "./lib/format";
import { Ae } from "./views/Ae";
import { Beds } from "./views/Beds";
import { Overview } from "./views/Overview";
import { About, Stub } from "./views/Static";

/**
 * The whole app. It loads the manifest and the trust list once, keeps what the
 * page shows in the URL, and picks the view to render.
 *
 * React note: the components below receive the state as props and call
 * `update` to change it. React then re-renders whatever depends on the change.
 */
export function App() {
  const [state, update] = useUrlState();
  const announce = useAnnounce();
  const manifest = useAsync(loadManifest, "manifest");
  const trustsPath = manifest.data?.tables.trusts?.path;
  const trusts = useAsync(
    () => (trustsPath ? loadParquet<TrustsRow>(trustsPath) : Promise.resolve([])),
    trustsPath ?? "none",
  );

  // Figures that failed a data-quality check; each view warns about the ones it shows.
  const issuesPath = manifest.data?.tables.validation_issues?.path;
  const issues = useAsync(
    () => (issuesPath ? loadParquet<ValidationIssuesRow>(issuesPath) : Promise.resolve([])),
    issuesPath ?? "none",
  );

  const seasons = manifest.data?.seasons ?? [];
  const current = seasons[seasons.length - 1]?.season ?? "";
  const previous = seasons.slice(0, -1).map((s) => s.season).reverse();
  // Default: the current season and last season.
  const visiblePrevious = state.seasons ? previous.filter((s) => state.seasons?.includes(s)) : previous.slice(0, 1);

  const setVisible = (next: string[], message: string) => {
    update({ seasons: [current, ...previous.filter((s) => next.includes(s))] });
    announce(message);
  };
  const toggleSeason = (season: string) => {
    const on = !visiblePrevious.includes(season);
    const next = on ? [...visiblePrevious, season] : visiblePrevious.filter((s) => s !== season);
    setVisible(next, `${season} ${on ? "shown" : "hidden"}. Showing ${next.length + 1} season${next.length ? "s" : ""}.`);
  };

  // "Show all previous seasons" is part-ticked when only some are shown.
  // `indeterminate` is a DOM property with no HTML attribute, so set it directly.
  const allBox = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allBox.current) {
      allBox.current.indeterminate = visiblePrevious.length > 0 && visiblePrevious.length < previous.length;
    }
  });

  const settings = (
    <fieldset className="compare">
      <legend>Compare with previous seasons</legend>
      <label className="check">
        <input
          ref={allBox}
          type="checkbox"
          aria-describedby="prev-hint"
          checked={previous.length > 0 && visiblePrevious.length === previous.length}
          onChange={(e) =>
            setVisible(e.target.checked ? previous : [], e.target.checked ? "All previous seasons shown." : "Previous seasons hidden.")
          }
        />{" "}
        Show all previous seasons
      </label>
      <p className="hint" id="prev-hint">
        Or pick seasons in any chart legend. Your choice applies to every chart.
      </p>
      <label className="check">
        <input
          type="checkbox"
          aria-describedby="align-hint"
          checked={state.align}
          onChange={(e) => {
            update({ align: e.target.checked });
            announce(e.target.checked ? "Previous seasons lined up by day of the week." : "Previous seasons lined up by date.");
          }}
        />{" "}
        Line up previous seasons by day of the week
      </label>
      <p className="hint" id="align-hint">
        Matches each Monday with a Monday, for measures with a weekly pattern such as bed occupancy. Dates in hover text and
        tables stay correct.
      </p>
    </fieldset>
  );

  const onView = (view: View) => {
    update({ view }, true);
    window.scrollTo(0, 0);
  };

  let body;
  if (manifest.error || trusts.error) {
    body = (
      <p role="alert">
        The data couldn't be loaded: {(manifest.error ?? trusts.error)?.message} Reload the page to try again.
      </p>
    );
  } else if (!manifest.data || !trusts.data) {
    body = <p aria-busy="true">Loading…</p>;
  } else if (state.view === "overview" || state.view === "ae" || state.view === "beds") {
    const View = { overview: Overview, ae: Ae, beds: Beds }[state.view];
    body = (
      <View
        manifest={manifest.data}
        trusts={trusts.data}
        issues={issues.error ? null : (issues.data ?? [])}
        state={state}
        update={update}
        announce={announce}
        visiblePrevious={visiblePrevious}
        onToggleSeason={toggleSeason}
      />
    );
  } else if (state.view === "illness") {
    body = (
      <Stub
        title="Illness"
        items={[
          "Flu: G&A and critical care beds occupied by laboratory-confirmed cases of influenza",
          "D&V and norovirus: adult and paediatric beds closed, with the unoccupied share",
          "RSV: paediatric beds closed",
        ]}
      />
    );
  } else if (state.view === "regions") {
    body = (
      <Stub
        title="Regions and trusts"
        items={["A sortable table of regions and trusts", "Small multiples comparing regions", "Multi-select trust comparison"]}
      />
    );
  } else {
    body = <About manifest={manifest.data} />;
  }

  const built = manifest.data?.built_at ? dMed.format(new Date(manifest.data.built_at)) : undefined;
  return (
    <Shell view={state.view} onView={onView} settings={settings} builtAt={built}>
      {body}
    </Shell>
  );
}
