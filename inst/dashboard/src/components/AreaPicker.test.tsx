// Regression tests for the area picker's keyboard and focus behaviour. jsdom has no
// layout, so the scrolling fixes are guarded by testing their cause (the window
// scroll listener, and the CSS that makes the list the scroll container).
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlaceOption } from "../data/places";
import { AreaPicker } from "./AreaPicker";

const options: PlaceOption[] = [
  { id: "ENG", label: "England (all acute trusts)", group: "England and regions" },
  { id: "R:London", label: "London (region)", group: "England and regions" },
  { id: "RJ6", label: "Croydon Health Services NHS Trust (RJ6)", group: "London trusts" },
  { id: "RJ1", label: "Guy's and St Thomas' NHS Foundation Trust (RJ1)", group: "London trusts" },
];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const setup = (onChange = vi.fn()) => {
  render(<AreaPicker options={options} value="ENG" onChange={onChange} />);
  return { input: screen.getByRole("combobox") as HTMLInputElement, onChange };
};

describe("AreaPicker", () => {
  it("selects the current area on focus, so typing replaces it", () => {
    const { input } = setup();
    act(() => input.focus());
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
    fireEvent.change(input, { target: { value: "r" } });
    expect(input.value).toBe("r");
  });

  it("does not reselect once the user has started typing", () => {
    const { input } = setup();
    act(() => input.focus());
    fireEvent.change(input, { target: { value: "r" } });
    input.setSelectionRange(1, 1);
    // React Aria refocuses the input as the list changes.
    fireEvent.focus(input);
    expect(input.selectionStart).toBe(1);
    expect(input.selectionEnd).toBe(1);
  });

  it("keeps accepting letters and filters the list as you type", () => {
    const { input } = setup();
    act(() => input.focus());
    for (const v of ["c", "cr", "cro"]) {
      fireEvent.change(input, { target: { value: v } });
      expect(input.value).toBe(v);
    }
    const names = screen.getAllByRole("option").map((o) => o.textContent);
    expect(names).toEqual(["Croydon Health Services NHS Trust (RJ6)"]);
  });

  it("moves through the list with the arrow keys and picks with Enter", () => {
    const { input, onChange } = setup();
    act(() => input.focus());
    fireEvent.keyDown(input, { key: "ArrowDown" }); // from the selected England
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("R:London");
  });

  it("stays open if the page scrolls just after focus, but closes on a later scroll", () => {
    vi.useFakeTimers({ toFake: ["performance"] });
    const { input } = setup();
    act(() => input.focus());
    expect(input.getAttribute("aria-expanded")).toBe("true");

    // The browser scrolling the input into view as focus arrives.
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(input.getAttribute("aria-expanded")).toBe("true");

    // A deliberate scroll later still closes the list.
    vi.advanceTimersByTime(600);
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });
});

describe("the dev-only React workaround", () => {
  it("hides console.timeStamp, which makes React's dev logging walk React Aria's props", async () => {
    vi.resetModules();
    const original = console.timeStamp;
    console.timeStamp = () => {};
    await import("../dev-fixes");
    expect(console.timeStamp).toBeUndefined();
    console.timeStamp = original;
  });
});

describe("the list's CSS", () => {
  const css = readFileSync(resolve(process.cwd(), "src/styles/app.css"), "utf8");
  const rule = (selector: string) => css.match(new RegExp(`^${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "m"))?.[1] ?? "";

  // React Aria scrolls the focused option within the ListBox element. If the popover
  // box scrolled instead, the arrow keys ran off the visible end and the list closed.
  it("scrolls in the list element, not the popover box", () => {
    expect(rule(".combo-list")).toMatch(/overflow:\s*auto/);
    expect(rule(".combo-pop")).not.toMatch(/overflow:\s*auto/);
  });
});
