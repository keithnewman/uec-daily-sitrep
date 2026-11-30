import { Swatch } from "./LineChart";

interface LegendProps {
  current: string;
  /** Every previous season, most recent first. */
  previous: string[];
  visible: string[];
  onToggle: (season: string) => void;
}

/**
 * The season legend. The current season is always shown. Each previous season
 * is a toggle button (aria-pressed) with a tick box, so whether it is shown
 * never depends on colour alone.
 */
export function Legend({ current, previous, visible, onToggle }: LegendProps) {
  return (
    <ul className="legend" aria-label="Seasons shown">
      <li className="fixed">
        <Swatch s={{ k: 0, slot: -1 }} />
        {current}, this season
      </li>
      {previous.map((season, slot) => {
        const on = visible.includes(season);
        return (
          <li key={season}>
            <button type="button" aria-pressed={on} data-season={season} onClick={() => onToggle(season)}>
              <span className="box" aria-hidden="true">{on ? "✓" : ""}</span>
              <Swatch s={{ k: 1, slot }} />
              {season}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
