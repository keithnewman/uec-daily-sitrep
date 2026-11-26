import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Legend } from "./Legend";

afterEach(cleanup);

describe("Legend", () => {
  it("always shows the current season, and makes each previous season a toggle", () => {
    const onToggle = vi.fn();
    render(<Legend current="2025-26" previous={["2024-25", "2023-24"]} visible={["2024-25"]} onToggle={onToggle} />);
    const list = screen.getByRole("list", { name: "Seasons shown" });
    expect(within(list).getAllByRole("listitem")[0]?.textContent).toBe("2025-26, this season");
    expect(within(list).queryByRole("button", { name: /2025-26/ })).toBeNull();
    const on = screen.getByRole("button", { name: "2024-25" });
    const off = screen.getByRole("button", { name: "2023-24" });
    expect(on.getAttribute("aria-pressed")).toBe("true");
    expect(off.getAttribute("aria-pressed")).toBe("false");
    // State is shown by a tick, not only by colour.
    expect(on.querySelector(".box")?.textContent).toBe("✓");
    expect(off.querySelector(".box")?.textContent).toBe("");
    fireEvent.click(off);
    expect(onToggle).toHaveBeenCalledWith("2023-24");
  });
});
