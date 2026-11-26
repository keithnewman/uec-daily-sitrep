// Colours for the Regions view's comparison chart: one line per charted area.

/** The most areas told apart on one chart: the --area1 to --area8 palette. */
export const MAX_LINES = 8;

/**
 * Each charted area's colour slot, 0 to MAX_LINES - 1. Colour follows the
 * area, not its rank: its place in the whole list when that fits the palette,
 * otherwise its place among those charted. Null when more than MAX_LINES are
 * charted, as they aren't drawn on one chart.
 */
export function areaSlots(pool: readonly string[], charted: readonly string[]): Map<string, number> | null {
  if (charted.length > MAX_LINES) return null;
  const order = pool.length <= MAX_LINES ? pool : charted;
  return new Map(charted.map((id) => [id, order.indexOf(id)]));
}
