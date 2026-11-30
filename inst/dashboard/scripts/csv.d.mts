/** Parses CSV text into one object per row, keyed by the header row. */
export function parseCsv(text: string): Record<string, string>[];
