import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CompositionBar } from "./CompositionBar";

afterEach(cleanup);

const parts = [
  { name: "Occupied", value: 1995, fill: "f-cat1" },
  { name: "Void", value: 1, fill: "f-cat2" },
  { name: "Free", value: 0, fill: "f-cat3" },
  { name: "Other", value: 4, fill: "f-other" },
];

describe("CompositionBar", () => {
  it("keys every part with its count and share, and draws only the parts above zero", () => {
    const { container } = render(<CompositionBar heading="How the open beds were used" parts={parts} total={2000} totalName="Open beds" note="A note." />);
    const keys = [...container.querySelectorAll(".comp-keys li")].map((li) =>
      [...li.querySelectorAll("span")].map((s) => s.textContent).filter(Boolean),
    );
    expect(keys).toEqual([
      ["Occupied", "1,995", "99.8%"],
      ["Void", "1", "under 0.1%"],
      ["Free", "0", "0.0%"],
      ["Other", "4", "0.2%"],
      ["Open beds", "2,000", "100%"],
    ]);
    const segs = [...container.querySelectorAll(".comp-seg")];
    expect(segs.map((s) => s.className)).toEqual(["comp-seg f-cat1", "comp-seg f-cat2", "comp-seg f-other"]);
    expect((segs[0] as HTMLElement).style.flexGrow).toBe("1995");
    expect(container.querySelector(".comp-bar")?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelector(".note")?.textContent).toBe("A note.");
  });

  it("leaves out the note when there is none", () => {
    const { container } = render(<CompositionBar heading="H" parts={parts} total={2000} totalName="Open beds" />);
    expect(container.querySelector(".note")).toBeNull();
  });
});
