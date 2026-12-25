import { describe, expect, it } from "vitest";
import { isRepeatedWallTime, zonedInstant, zonedInstantAtOrAfter } from "./zonedInstant";

describe("isRepeatedWallTime", () => {
  const repeated = (instant: string, zone: string) => isRepeatedWallTime(new Date(instant), zone);

  it("is true for both passes of the hour the clocks repeat, and only for them", () => {
    expect(repeated("2026-10-24T23:30:00Z", "Europe/Berlin")).toBe(false);
    expect(repeated("2026-10-25T00:30:00Z", "Europe/Berlin")).toBe(true);
    expect(repeated("2026-10-25T01:30:00Z", "Europe/Berlin")).toBe(true);
    expect(repeated("2026-10-25T02:00:00Z", "Europe/Berlin")).toBe(false);
  });

  it("knows a zone that repeats half an hour", () => {
    expect(repeated("2026-04-04T14:45:00Z", "Australia/Lord_Howe")).toBe(true);
    expect(repeated("2026-04-04T15:15:00Z", "Australia/Lord_Howe")).toBe(true);
    expect(repeated("2026-04-04T14:15:00Z", "Australia/Lord_Howe")).toBe(false);
  });

  it("is false when clocks go forward", () => {
    expect(repeated("2026-03-29T01:00:00Z", "Europe/Berlin")).toBe(false);
  });
});

describe("zonedInstantAtOrAfter", () => {
  it("gives the first instant of a day whose midnight daylight saving skips", () => {
    expect(zonedInstant("2026-04-24", 0, "Africa/Cairo")).toBeNull();
    expect(zonedInstantAtOrAfter("2026-04-24", 0, "Africa/Cairo")?.toISOString()).toBe(
      "2026-04-23T22:00:00.000Z",
    );
  });
});

function iso(date: string, minute: number, zone: string): string | null {
  return zonedInstant(date, minute, zone)?.toISOString() ?? null;
}

const firstAfter = (date: string, minute: number, zone: string) =>
  zonedInstantAtOrAfter(date, minute, zone)?.toISOString();

describe("zones with unusual clock changes", () => {
  it("skips and repeats only half an hour on Lord Howe Island", () => {
    const zone = "Australia/Lord_Howe";
    expect(iso("2026-10-04", 119, zone)).toBe("2026-10-03T15:29:00.000Z");
    expect(iso("2026-10-04", 135, zone)).toBeNull();
    expect(firstAfter("2026-10-04", 135, zone)).toBe("2026-10-03T15:30:00.000Z");
    expect(iso("2026-10-04", 150, zone)).toBe("2026-10-03T15:30:00.000Z");
    expect(iso("2026-04-05", 105, zone)).toBe("2026-04-04T14:45:00.000Z");
    expect(iso("2026-04-05", 120, zone)).toBe("2026-04-04T15:30:00.000Z");
  });

  it("has no instant at all on the day Samoa left out", () => {
    const zone = "Pacific/Apia";
    expect(iso("2011-12-29", 1439, zone)).toBe("2011-12-30T09:59:00.000Z");
    for (const minute of [0, 720, 1439]) expect(iso("2011-12-30", minute, zone)).toBeNull();
    expect(firstAfter("2011-12-30", 0, zone)).toBe("2011-12-30T10:00:00.000Z");
    expect(iso("2011-12-31", 0, zone)).toBe("2011-12-30T10:00:00.000Z");
  });

  it("skips and repeats the hour around midnight in Chile", () => {
    const zone = "America/Santiago";
    expect(iso("2026-09-06", 0, zone)).toBeNull();
    expect(firstAfter("2026-09-06", 0, zone)).toBe("2026-09-06T04:00:00.000Z");
    expect(iso("2026-04-04", 1410, zone)).toBe("2026-04-05T02:30:00.000Z");
    expect(iso("2026-04-05", 0, zone)).toBe("2026-04-05T04:00:00.000Z");
  });

  it("gives nothing for a date that is not one", () => {
    expect(iso("not a date", 0, "Asia/Kathmandu")).toBeNull();
    expect(firstAfter("not a date", 0, "Asia/Kathmandu")).toBeUndefined();
  });
});

describe("zonedInstant", () => {
  it("applies the summer offset", () => {
    expect(iso("2026-07-10", 540, "Europe/Berlin")).toBe("2026-07-10T07:00:00.000Z");
  });

  it("returns null for a time skipped by daylight saving", () => {
    expect(iso("2026-03-29", 150, "Europe/Berlin")).toBeNull();
  });

  it("returns the first occurrence of a repeated time east of UTC", () => {
    expect(iso("2026-10-25", 150, "Europe/Berlin")).toBe("2026-10-25T00:30:00.000Z");
  });

  it("returns the first occurrence of a repeated time west of UTC", () => {
    expect(iso("2026-11-01", 90, "America/New_York")).toBe("2026-11-01T05:30:00.000Z");
  });

  it("rolls minute 1440 over to the next midnight", () => {
    expect(iso("2026-07-10", 1440, "UTC")).toBe("2026-07-11T00:00:00.000Z");
  });

  it("resolves midnight in a zone far ahead of UTC", () => {
    expect(iso("2026-01-12", 0, "Pacific/Auckland")).toBe("2026-01-11T11:00:00.000Z");
  });
});
