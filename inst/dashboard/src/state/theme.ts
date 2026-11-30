// Light, dark or follow the device. The choice is saved in localStorage and
// applied as data-theme on <html>; index.html applies it again before first
// paint, so the page never flashes the wrong theme.
export type Theme = "system" | "light" | "dark";
export const THEME_KEY = "uec-sitrep-theme";

export function readTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage can be blocked (private windows); the choice still applies now.
  }
}
