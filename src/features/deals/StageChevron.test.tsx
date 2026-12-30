// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { stubRadixDom } from "@/test/radixDom";
import { StageChevron } from "./StageChevron";

beforeAll(stubRadixDom);
afterEach(cleanup);

function alphaOf(rgba: string): number {
  const m = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(rgba);
  return m === null ? Number.NaN : Number.parseFloat(m[1] ?? "");
}
function rgbPrefix(rgba: string): string {
  const m = /^(rgba\(\d+, \d+, \d+),/.exec(rgba);
  return m?.[1] ?? "";
}

const stages = [
  { id: "s0", name: "Qualified" },
  { id: "s1", name: "Contact" },
  { id: "s2", name: "Demo" },
];

describe("StageChevron (Add deal stage picker)", () => {
  it("tints each segment in the hue of its stage's order, the first two as literal rgb values", () => {
    render(<StageChevron stages={stages} selectedId="s0" onSelect={vi.fn()} />);
    const fills = stages.map((s) =>
      rgbPrefix(screen.getByRole("radio", { name: s.name }).style.backgroundColor),
    );
    expect(fills[0]).toBe("rgba(148, 163, 184");
    expect(fills[1]).toBe("rgba(96, 165, 250");
    expect(fills[2]).not.toBe(fills[1]);
  });

  it("emphasizes the selected stage with a deeper fill + bold; others stay light", () => {
    render(<StageChevron stages={stages} selectedId="s1" onSelect={vi.fn()} />);
    const selected = screen.getByRole("radio", { name: "Contact" });
    const other = screen.getByRole("radio", { name: "Demo" });
    expect(alphaOf(selected.style.backgroundColor)).toBeGreaterThan(
      alphaOf(other.style.backgroundColor),
    );
    expect(selected.style.fontWeight).toBe("600");
    expect(other.style.fontWeight).not.toBe("600");
  });

  it("selecting a stage calls onSelect with that stage id", () => {
    const onSelect = vi.fn();
    render(<StageChevron stages={stages} selectedId="s0" onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("radio", { name: "Demo" }));
    expect(onSelect).toHaveBeenCalledWith("s2");
  });

  it("shows the full name of a shortened stage in a tooltip", async () => {
    render(<StageChevron stages={stages} selectedId="s0" onSelect={vi.fn()} />);
    fireEvent.focus(screen.getByRole("radio", { name: "Contact" }));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Contact");
  });
});
