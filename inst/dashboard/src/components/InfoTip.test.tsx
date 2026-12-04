import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SOURCE_TEXT } from "../data/measures";
import { InfoTip } from "./InfoTip";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const setup = () => {
  render(
    <>
      <InfoTip measure="esc" name="escalation beds open" />
      <p>Outside</p>
    </>,
  );
  const button = screen.getByRole("button", { name: "About escalation beds open" });
  const status = button.parentElement?.querySelector('[role="status"]') as HTMLElement;
  return { button, status };
};

describe("InfoTip", () => {
  it("writes the definition and its source into a live region just after opening", () => {
    const { button, status } = setup();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    // Empty at first, so screen readers notice the text arriving.
    expect(status.textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(status.textContent).toContain("G&A escalation beds available on the day of reporting");
    expect(status.textContent).toContain(SOURCE_TEXT.guidance);
    expect(status.querySelector("a")?.getAttribute("href")).toMatch(/^https:\/\/www\.england\.nhs\.uk\//);
  });

  it("marks up abbreviations in the definition", () => {
    const { button, status } = setup();
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(status.querySelector("abbr")?.getAttribute("title")).toBe("General and acute");
  });

  it("closes on Escape, returning focus to the button", () => {
    const { button, status } = setup();
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(50);
    });
    fireEvent.keyDown(button, { key: "Escape" });
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(status.textContent).toBe("");
    expect(document.activeElement).toBe(button);
  });

  it("closes on a click outside", () => {
    const { button } = setup();
    fireEvent.click(button);
    fireEvent.click(screen.getByText("Outside"));
    expect(button.getAttribute("aria-expanded")).toBe("false");
  });
});
