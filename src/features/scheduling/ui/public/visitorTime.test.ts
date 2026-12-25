import { describe, expect, it } from "vitest";
import {
  dayLabel,
  groupByDay,
  monthOf,
  monthRange,
  offsetLabel,
  timeLabel,
  usesTwelveHours,
  zoneLabel,
} from "./visitorTime";

const LATE = "2030-01-08T23:30:00.000Z";
const NOON = "2030-01-08T12:00:00.000Z";
const DAY_MS = 86_400_000;
const PLAIN_SPACE = " ";

describe("groupByDay", () => {
  it("puts each start on its day in the given zone", () => {
    expect([...groupByDay([NOON, LATE], "Europe/Berlin")]).toEqual([
      ["2030-01-08", [NOON]],
      ["2030-01-09", [LATE]],
    ]);
    expect([...groupByDay([NOON, LATE], "America/New_York")]).toEqual([
      ["2030-01-08", [NOON, LATE]],
    ]);
  });

  it("keeps the 25 hours of a clock-change day together", () => {
    const first = "2026-10-24T22:00:00.000Z";
    const last = "2026-10-25T22:59:00.000Z";
    const next = "2026-10-25T23:00:00.000Z";
    expect([...groupByDay([first, last, next], "Europe/Berlin")]).toEqual([
      ["2026-10-25", [first, last]],
      ["2026-10-26", [next]],
    ]);
  });
});

describe("a time the clocks repeat", () => {
  const berlin = { zone: "Europe/Berlin", hour12: false };

  it("carries its UTC offset, and its neighbours do not", () => {
    const starts = ["23:30", "00:30", "01:30", "02:30"].map(
      (time, i) => `2026-10-${i === 0 ? 24 : 25}T${time}:00.000Z`,
    );
    expect(starts.map((start) => timeLabel(start, berlin))).toEqual([
      "01:30",
      "02:30 (UTC+2)",
      "02:30 (UTC+1)",
      "03:30",
    ]);
  });
});

describe("monthRange", () => {
  it("runs from the first midnight of the month to the first of the next, in the zone", () => {
    expect(monthRange("2029-12", "Europe/Berlin")).toEqual({
      from: "2029-11-30T23:00:00.000Z",
      to: "2029-12-31T23:00:00.000Z",
    });
  });

  it("stays within 42 days in every month, clock changes included", () => {
    for (const month of ["2030-02", "2030-03", "2030-10", "2030-12"]) {
      const { from, to } = monthRange(month, "America/New_York");
      const days = (Date.parse(to) - Date.parse(from)) / DAY_MS;
      expect(days).toBeGreaterThan(27);
      expect(days).toBeLessThan(42);
    }
  });

  it("names the month an instant falls in for the zone", () => {
    expect(monthOf("2030-01-31T23:30:00.000Z", "Europe/Berlin")).toBe("2030-02");
    expect(monthOf("2030-01-31T23:30:00.000Z", "UTC")).toBe("2030-01");
  });
});

describe("labels", () => {
  it("follows the locale's 12 or 24 hour style", () => {
    expect(usesTwelveHours("en-US")).toBe(true);
    expect(usesTwelveHours("en-GB")).toBe(false);
    expect(usesTwelveHours("de-DE")).toBe(false);
    const at = (hour12: boolean) =>
      timeLabel("2030-01-08T08:00:00.000Z", { zone: "Europe/Berlin", hour12 }).replace(
        /\s/gu,
        PLAIN_SPACE,
      );
    expect(at(true)).toBe("9:00 AM");
    expect(at(false)).toBe("09:00");
  });

  it("names the day without a year", () => {
    expect(dayLabel("2026-12-29")).toBe("Tue 29 December");
  });

  it("gives the offset in force on that date, not today's", () => {
    expect(offsetLabel("2030-01-08T12:00:00.000Z", "Europe/Berlin")).toBe("UTC+1");
    expect(offsetLabel("2030-07-08T12:00:00.000Z", "Europe/Berlin")).toBe("UTC+2");
    expect(offsetLabel("2030-01-08T12:00:00.000Z", "Asia/Kolkata")).toBe("UTC+5:30");
    expect(offsetLabel("2030-01-08T12:00:00.000Z", "Europe/London")).toBe("UTC+0");
  });

  it("shows zone names with spaces", () => {
    expect(zoneLabel("America/New_York")).toBe("America/New York");
  });
});
