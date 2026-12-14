import { afterEach, describe, expect, it, vi } from "vitest";
import { zonedDayNumber, zonedYear } from "./zonedDay";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("zonedDayNumber", () => {
  const instant = new Date("2026-07-02T15:30:00Z");

  it("differs by one day across zones that straddle midnight", () => {
    expect(
      zonedDayNumber(instant, "Asia/Tokyo") - zonedDayNumber(instant, "America/New_York"),
    ).toBe(1);
  });

  it("ignores the process zone", () => {
    const expected = zonedDayNumber(instant, "America/New_York");
    vi.stubEnv("TZ", "Pacific/Kiritimati");
    expect(zonedDayNumber(instant, "America/New_York")).toBe(expected);
  });

  it("counts whole days between two instants", () => {
    const earlier = new Date("2026-07-01T03:00:00Z");
    expect(zonedDayNumber(instant, "UTC") - zonedDayNumber(earlier, "UTC")).toBe(1);
  });
});

describe("zonedYear", () => {
  it("returns the year in the given zone", () => {
    const instant = new Date("2026-01-01T02:00:00Z");
    expect(zonedYear(instant, "America/New_York")).toBe(2025);
    expect(zonedYear(instant, "Asia/Tokyo")).toBe(2026);
  });
});
