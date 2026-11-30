import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Popover } from "./Popover";

afterEach(cleanup);

const setup = () => {
  render(
    <>
      <Popover button="Settings">
        <label>
          <input type="checkbox" /> An option
        </label>
      </Popover>
      <p>Outside</p>
    </>,
  );
  const button = screen.getByRole("button", { name: "Settings" });
  const panel = document.getElementById(button.getAttribute("aria-controls") ?? "") as HTMLElement;
  return { button, panel };
};

describe("Popover", () => {
  it("is a disclosure: the button controls the panel and says whether it is open", () => {
    const { button, panel } = setup();
    expect(panel.hidden).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(button);
    expect(panel.hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(button);
    expect(panel.hidden).toBe(true);
  });

  it("closes on Escape and returns focus to the button", () => {
    const { button, panel } = setup();
    fireEvent.click(button);
    const box = screen.getByRole("checkbox");
    box.focus();
    fireEvent.keyDown(box, { key: "Escape" });
    expect(panel.hidden).toBe(true);
    expect(document.activeElement).toBe(button);
  });

  it("closes on a click outside, but not on a click inside", () => {
    const { button, panel } = setup();
    fireEvent.click(button);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(panel.hidden).toBe(false);
    fireEvent.click(screen.getByText("Outside"));
    expect(panel.hidden).toBe(true);
  });

  it("names an icon-only button, and Escape hides its hover tooltip until the pointer leaves", () => {
    render(<Popover button={<svg aria-hidden="true" />} label="Theme: Dark" tip="Theme: Dark">panel</Popover>);
    const button = screen.getByRole("button", { name: "Theme: Dark" });
    expect(button.getAttribute("data-tip")).toBe("Theme: Dark");
    fireEvent.keyDown(button, { key: "Escape" });
    expect(button.classList.contains("tip-off")).toBe(true);
    fireEvent.pointerLeave(button);
    expect(button.classList.contains("tip-off")).toBe(false);
  });
});
