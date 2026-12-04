import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useAnnounce } from "../state/live";
import { applyTheme, readTheme, type Theme } from "../state/theme";
import { viewHref, type View } from "../state/url";
import { Popover } from "./Popover";

export const VIEW_TITLES: Record<View, string> = {
  overview: "Overview",
  ae: "A&E closures and diverts",
  beds: "Beds",
  illness: "Illness",
  staff: "Staff absences",
  regions: "Regions and trusts",
  dictionary: "Data files and dictionary",
  about: "About the data",
};
const NAV: [View, string][] = [
  ["overview", "Overview"],
  ["ae", "A&E"],
  ["beds", "Beds"],
  ["illness", "Illness"],
  ["staff", "Staff"],
  ["regions", "Regions & trusts"],
  ["dictionary", "Data"],
  ["about", "About"],
];
export const SITE_NAME = "UEC Daily SitRep Explorer";
export const SOURCE_URL = "https://www.england.nhs.uk/statistics/statistical-work-areas/uec-sitrep/";
export const REPO_URL = "https://github.com/keithnewman/uec-daily-sitrep";

// GitHub mark from Octicons (MIT licence), drawn inline so no image is fetched.
const GITHUB_MARK = (
  <svg width="20" height="20" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path
      fill="currentColor"
      d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"
    />
  </svg>
);

const GEAR = (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="btn-icon">
    <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" />
    <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
  </svg>
);

const MENU_ICON = (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d="M3 6h18M3 12h18M3 18h18" stroke="currentColor" strokeWidth="2" />
  </svg>
);

const THEME_ICONS: Record<Theme, ReactNode> = {
  system: (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="3" y="4" width="18" height="12" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 20h8M12 16v4" stroke="currentColor" strokeWidth="2" />
    </svg>
  ),
  light: (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" stroke="currentColor" strokeWidth="2" />
    </svg>
  ),
  dark: (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  ),
};

function ThemeControl() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const announce = useAnnounce();
  const label = `Theme: ${theme[0]?.toUpperCase()}${theme.slice(1)}`;
  return (
    <Popover button={THEME_ICONS[theme]} buttonClassName="iconbtn" label={label} tip={label} panelClassName="narrow">
      <fieldset className="theme">
        <legend>Theme</legend>
        <div className="seg">
          {(["system", "light", "dark"] as Theme[]).map((t) => (
            <label key={t}>
              <input
                type="radio"
                name="theme"
                value={t}
                checked={theme === t}
                onChange={() => {
                  setTheme(t);
                  applyTheme(t);
                  announce(t === "system" ? "Theme follows your device setting." : `${t === "dark" ? "Dark" : "Light"} theme on.`);
                }}
              />
              <span>{t[0]?.toUpperCase() + t.slice(1)}</span>
            </label>
          ))}
        </div>
        <p className="hint">System follows your device setting.</p>
      </fieldset>
    </Popover>
  );
}

interface ShellProps {
  view: View;
  onView: (view: View) => void;
  settings: ReactNode;
  builtAt?: string;
  children: ReactNode;
}

/** Skip link, header, nav with the theme, GitHub and Settings controls on the right, main and footer. */
export function Shell({ view, onView, settings, builtAt, children }: ShellProps) {
  useEffect(() => {
    document.title = `${VIEW_TITLES[view]} - ${SITE_NAME}`;
  }, [view]);

  // On narrow screens (see app.css) the view links collapse behind a Menu button, so the
  // sticky nav stays one row high. It is a disclosure: the button shows and hides an
  // ordinary list of links. Choosing a view or pressing Escape closes it.
  //
  // React note: `useState` keeps `menuOpen` between renders; calling `setMenuOpen`
  // re-renders the Shell with the new value. `useRef` gives direct access to the button,
  // to move focus back to it.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // Only on the button and the links: the theme and Settings popovers handle their own Escape.
  const closeOnEscape = (e: KeyboardEvent) => {
    if (e.key === "Escape" && menuOpen) {
      setMenuOpen(false);
      menuButton.current?.focus();
    }
  };

  // The nav sticks to the top of the window, so anything scrolled to sits below it
  // (WCAG 2.4.11: focus mustn't be hidden). Its height changes as it wraps or the text
  // grows, so a ResizeObserver keeps --nav-h up to date for scroll-padding in app.css.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => root.style.setProperty("--nav-h", `${nav.offsetHeight}px`));
    observer.observe(nav);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--nav-h");
    };
  }, []);

  return (
    <>
      <a className="skip" href="#main">
        Skip to main content
      </a>
      <header className="site">
        <div className="wrap">
          <div className="brand">
            <h1>{SITE_NAME}</h1>
            <p>Unofficial: not affiliated with NHS England. Data from the UEC Daily SitRep, under the Open Government Licence.</p>
          </div>
        </div>
      </header>
      <nav className="views" aria-label="Views" ref={navRef}>
        <div className="wrap nav-bar">
          <button
            ref={menuButton}
            type="button"
            className="nav-toggle"
            aria-expanded={menuOpen}
            aria-controls="nav-links"
            onClick={() => setMenuOpen(!menuOpen)}
            onKeyDown={closeOnEscape}
          >
            {MENU_ICON}
            <span>Menu</span>
          </button>
          {/* Catches Escape from the links inside, to close the narrow-screen menu. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
          <ul id="nav-links" className={menuOpen ? "nav-links open" : "nav-links"} onKeyDown={closeOnEscape}>
            {NAV.map(([v, text]) => (
              <li key={v}>
                <a
                  href={viewHref(v)}
                  aria-current={view === v ? "page" : undefined}
                  onClick={(e) => {
                    e.preventDefault();
                    setMenuOpen(false);
                    onView(v);
                    document.getElementById("main")?.focus({ preventScroll: true });
                  }}
                >
                  {text}
                </a>
              </li>
            ))}
          </ul>
          <ul className="nav-tools">
            <li>
              <a
                className="repo-link"
                href={REPO_URL}
                target="_blank"
                rel="noopener"
                aria-label="GitHub repository (opens in new tab)"
                title="GitHub repository"
              >
                {GITHUB_MARK}
              </a>
            </li>
            <li>
              <ThemeControl />
            </li>
            <li>
              <Popover button={GEAR} buttonClassName="iconbtn" label="Settings" tip="Settings">
                {settings}
              </Popover>
            </li>
          </ul>
        </div>
      </nav>
      <main id="main" tabIndex={-1}>
        <div className="wrap stack">{children}</div>
      </main>
      <footer className="site">
        <div className="wrap">
          <p>
            Source: NHS England,{" "}
            <a href={SOURCE_URL} target="_blank" rel="noopener">
              Urgent and Emergency Care Daily Situation Reports<span className="new-tab"> (opens in new tab)</span>
            </a>
            , published weekly in winter. Contains public sector information licensed under the Open Government Licence v3.0.
          </p>
          <p>
            This site is independent and is not endorsed by NHS England.{" "}
            <a
              href={viewHref("about")}
              onClick={(e) => {
                e.preventDefault();
                onView("about");
              }}
            >
              About the data and accessibility
            </a>
          </p>
          {builtAt && <p>Data last built {builtAt}.</p>}
        </div>
      </footer>
    </>
  );
}
