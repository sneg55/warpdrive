import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  instantFromParts,
  shiftWallClock,
  zonedCalendarDay,
  zonedDayNumber,
  zonedDayStart,
  zonedMinuteOfDay,
  zonedTime,
  zonedYear,
  zonedYmd,
} from "./zonedDay";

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

const PROCESS_ZONES = ["UTC", "Asia/Tokyo", "America/Los_Angeles"];
const NY = "America/New_York";

describe.each(PROCESS_ZONES)("wall clock conversion in a %s process", (processZone) => {
  beforeEach(() => {
    vi.stubEnv("TZ", processZone);
  });

  it.each([
    ["2026-07-15", "09:00", NY, "2026-07-15T13:00:00.000Z"],
    ["2026-01-15", "09:00", NY, "2026-01-15T14:00:00.000Z"],
    ["2026-07-15", "00:00", "Asia/Kolkata", "2026-07-14T18:30:00.000Z"],
    ["2026-07-15", "00:15", "Asia/Kathmandu", "2026-07-14T18:30:00.000Z"],
    ["2026-07-15", "23:59", "Pacific/Kiritimati", "2026-07-15T09:59:00.000Z"],
    ["2026-07-15", "00:00", "Pacific/Pago_Pago", "2026-07-15T11:00:00.000Z"],
  ])("round-trips %s %s in %s", (ymd, time, zone, iso) => {
    const instant = instantFromParts(ymd, time, zone);
    expect(instant?.toISOString()).toBe(iso);
    expect(zonedYmd(new Date(iso), zone)).toBe(ymd);
    expect(zonedTime(new Date(iso), zone)).toBe(time);
  });

  it("moves a time inside a spring-forward gap to the first time that exists", () => {
    expect(instantFromParts("2026-03-08", "02:30", NY)?.toISOString()).toBe(
      "2026-03-08T07:00:00.000Z",
    );
  });

  it("takes the first occurrence of a time repeated in autumn", () => {
    expect(instantFromParts("2026-11-01", "01:30", NY)?.toISOString()).toBe(
      "2026-11-01T05:30:00.000Z",
    );
  });

  it("starts a day whose midnight does not exist at its first instant", () => {
    const start = zonedDayStart("2026-03-29", 0, "Asia/Beirut");
    expect(start.toISOString()).toBe("2026-03-28T22:00:00.000Z");
    expect(zonedYmd(start, "Asia/Beirut")).toBe("2026-03-29");
  });

  it("keeps the wall time when moving across a transition", () => {
    const saturday = new Date("2026-03-07T14:00:00.000Z");
    expect(shiftWallClock(saturday, 1, 0, NY).toISOString()).toBe("2026-03-08T13:00:00.000Z");
  });

  it("reads the minute of the day and the calendar day in the zone", () => {
    const instant = new Date("2026-07-15T20:15:00.000Z");
    expect(zonedMinuteOfDay(instant, "Asia/Kolkata")).toBe(105);
    const day = zonedCalendarDay(instant, "Asia/Kolkata");
    expect([day.getFullYear(), day.getMonth(), day.getDate()]).toEqual([2026, 6, 16]);
  });
});

describe("instantFromParts", () => {
  it.each([
    ["2026-02-30", "09:00"],
    ["2026-02-10", "25:00"],
    ["", ""],
  ])("rejects %s %s", (ymd, time) => {
    expect(instantFromParts(ymd, time, NY)).toBeNull();
  });
});
