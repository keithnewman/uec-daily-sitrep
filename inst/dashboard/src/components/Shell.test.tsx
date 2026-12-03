import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LiveRegionProvider } from "../state/live";
import { THEME_KEY } from "../state/theme";
import type { View } from "../state/url";
import { REPO_URL, Shell } from "./Shell";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const shell = (view: View = "overview", onView = vi.fn()) => {
  const r = render(
    <LiveRegionProvider>
      <Shell view={view} onView={onView} settings={<p>Settings panel</p>} builtAt="18 Dec 2025">
        <p>Body</p>
      </Shell>
    </LiveRegionProvider>,
  );
  return { ...r, onView };
};

describe("Shell", () => {
  it("publishes the sticky nav's height as --nav-h, for the scroll padding that keeps focus clear of it", () => {
    // jsdom has no ResizeObserver or layout, so stand in for both.
    let notify = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(cb: () => void) {
          notify = cb;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const { unmount } = shell();
    const nav = screen.getByRole("navigation", { name: "Views" });
    Object.defineProperty(nav, "offsetHeight", { value: 98, configurable: true });
    notify();
    expect(document.documentElement.style.getPropertyValue("--nav-h")).toBe("98px");
    unmount();
    expect(disconnect).toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue("--nav-h")).toBe("");
    vi.unstubAllGlobals();
  });

  it("has the landmarks, a skip link to main, and the unofficial disclaimer", () => {
    shell();
    const skip = screen.getByRole("link", { name: "Skip to main content" });
    expect(skip.getAttribute("href")).toBe("#main");
    const main = screen.getByRole("main");
    expect(main.id).toBe("main");
    expect(main.tabIndex).toBe(-1);
    expect(screen.getByRole("banner").textContent).toContain("Unofficial: not affiliated with NHS England.");
    expect(screen.getByRole("navigation", { name: "Views" })).toBeTruthy();
    expect(screen.getByRole("contentinfo").textContent).toContain("Data last built 18 Dec 2025.");
  });

  it("marks the current view in the nav and the document title", () => {
    shell("illness");
    expect(screen.getByRole("link", { name: "Illness" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Overview" }).hasAttribute("aria-current")).toBe(false);
    expect(document.title).toBe("Illness - UEC Daily SitRep Explorer");
  });

  it("navigates without reloading, and moves focus to main", () => {
    const { onView } = shell();
    const link = screen.getByRole("link", { name: "Beds" });
    expect(link.getAttribute("href")).toBe("?view=beds");
    fireEvent.click(link);
    expect(onView).toHaveBeenCalledWith("beds");
    expect(document.activeElement).toBe(screen.getByRole("main"));
  });

  it("collapses the views behind a Menu disclosure button on narrow screens", () => {
    const { onView } = shell();
    const button = screen.getByRole("button", { name: "Menu" });
    const list = document.getElementById("nav-links") as HTMLElement;
    expect(button.getAttribute("aria-controls")).toBe("nav-links");
    // The CSS hides the list on narrow screens unless it has the "open" class.
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(list.classList.contains("open")).toBe(false);

    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(list.classList.contains("open")).toBe(true);

    // Choosing a view closes it.
    fireEvent.click(screen.getByRole("link", { name: "Staff" }));
    expect(onView).toHaveBeenCalledWith("staff");
    expect(button.getAttribute("aria-expanded")).toBe("false");

    // Escape from a link closes it and returns focus to the button.
    fireEvent.click(button);
    const link = screen.getByRole("link", { name: "Beds" });
    link.focus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(button);
  });

  it("says when the source link opens a new tab, and doesn't give that tab access to this one", () => {
    shell();
    const link = screen.getByRole("link", { name: /Urgent and Emergency Care Daily Situation Reports/ });
    expect(link.textContent).toContain("(opens in new tab)");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener");
  });

  it("links to the GitHub repository in a new tab, with an accessible name", () => {
    shell();
    const link = screen.getByRole("link", { name: "GitHub repository (opens in new tab)" });
    expect(link.getAttribute("href")).toBe(REPO_URL);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener");
  });

  it("names the theme button after the saved choice, and checks its radio", () => {
    localStorage.setItem(THEME_KEY, "light");
    shell();
    fireEvent.click(screen.getByRole("button", { name: "Theme: Light" }));
    expect((screen.getByRole("radio", { name: "Light" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("group", { name: "Theme" })).toBeTruthy();
  });
});
