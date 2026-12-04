import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveRegionProvider, useAnnounce } from "./live";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

let announce: (m: string) => void = () => {};
function Grab() {
  announce = useAnnounce();
  return null;
}
const setup = () => {
  render(
    <LiveRegionProvider>
      <Grab />
    </LiveRegionProvider>,
  );
  return screen.getByRole("status");
};

describe("the live region", () => {
  it("is one polite status region", () => {
    const region = setup();
    expect(region.getAttribute("aria-live")).toBe("polite");
  });

  it("clears before each message, so a repeated message is read out again", () => {
    const region = setup();
    act(() => announce("Dark theme on."));
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(region.textContent).toBe("Dark theme on.");
    act(() => announce("Dark theme on."));
    expect(region.textContent).toBe("");
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(region.textContent).toBe("Dark theme on.");
  });

  it("reads only the last of several quick messages", () => {
    const region = setup();
    act(() => {
      announce("First.");
      announce("Second.");
    });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(region.textContent).toBe("Second.");
  });
});
