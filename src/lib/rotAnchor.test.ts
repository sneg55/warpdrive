import { describe, expect, it } from "vitest";
import { rotAnchor } from "./rotAnchor";

const entered = new Date("2026-07-02T00:00:00Z");

describe("rotAnchor", () => {
  it("is the stage entry when there is no last activity", () => {
    expect(rotAnchor(entered, null)).toBe(entered);
  });

  it("is the later of stage entry and last activity", () => {
    const later = new Date("2026-07-05T00:00:00Z");
    const earlier = new Date("2026-06-01T00:00:00Z");
    expect(rotAnchor(entered, later)).toBe(later);
    expect(rotAnchor(entered, earlier)).toBe(entered);
  });
});
