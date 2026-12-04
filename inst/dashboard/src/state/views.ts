// The dashboard's views. Each has its own path (`<base>beds/`), except the
// default, which is the site root. vite.config.ts imports this list to write an
// index.html for each path, so keep this file free of other imports.
export const VIEWS = ["overview", "ae", "beds", "illness", "staff", "regions", "dictionary", "about"] as const;
export type View = (typeof VIEWS)[number];
export const DEFAULT_VIEW: View = "overview";
