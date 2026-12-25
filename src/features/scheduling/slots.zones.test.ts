import { describe, expect, it } from "vitest";
import { at, general, hours, slotsOf } from "./slotTestRules";

function berlin(startMinute: number, endMinute: number) {
  return general({
    timeZone: "Europe/Berlin",
    weeklyHours: hours(["7"], [startMinute, endMinute]),
  });
}

function day(date: string) {
  return { start: at("00:00", date), end: at("23:00", date) };
}

const SPRING = day("2026-03-29");
const BEFORE_SPRING = at("00:00", "2026-03-01");

const EVERY_DAY = ["1", "2", "3", "4", "5", "6", "7"] as const;

function sixWeeksAroundTheClock(duration: number) {
  const open = general({
    timeZone: "Europe/Berlin",
    weeklyHours: hours([...EVERY_DAY], [0, 1440]),
  });
  const range = { start: BEFORE_SPRING, end: at("00:00", "2026-04-12") };
  return slotsOf(open, { duration, range, now: BEFORE_SPRING });
}

function countingClockReads<T>(work: () => T): { reads: number; result: T } {
  const prototype = Object.getPrototypeOf(new Intl.DateTimeFormat()) as Intl.DateTimeFormat;
  const original = Object.getOwnPropertyDescriptor(prototype, "format") ?? {};
  let reads = 0;
  Object.defineProperty(prototype, "format", {
    configurable: true,
    get(this: Intl.DateTimeFormat) {
      reads += 1;
      return original.get?.call(this) as Intl.DateTimeFormat["format"];
    },
  });
  try {
    const result = work();
    return { reads, result };
  } finally {
    Object.defineProperty(prototype, "format", original);
  }
}

describe("the work a slot request can cause", () => {
  it("reads the zone's clock a few times a day, not once for every slot", () => {
    const { reads, result: slots } = countingClockReads(() => sixWeeksAroundTheClock(5));

    expect(slots.length).toBeGreaterThan(12_000);
    expect(reads).toBeGreaterThan(0);
    expect(reads).toBeLessThan(500);
  });

  it("steps a very short meeting no finer than the shortest a link can have", () => {
    const starts = sixWeeksAroundTheClock(1);
    expect(starts).toHaveLength(sixWeeksAroundTheClock(5).length);
    expect(starts.slice(0, 2)).toEqual(["2026-03-01T00:00:00.000Z", "2026-03-01T00:05:00.000Z"]);
  });
});

describe("generateSlots across zones and daylight saving", () => {
  it("skips the wall-clock hour that does not exist", () => {
    const result = slotsOf(berlin(60, 240), { duration: 60, range: SPRING, now: BEFORE_SPRING });
    expect(result).toEqual(["2026-03-29T00:00:00.000Z", "2026-03-29T01:00:00.000Z"]);
  });

  it("ends a window that closes inside the gap at the first instant after it", () => {
    const result = slotsOf(berlin(60, 150), { range: SPRING, now: BEFORE_SPRING });
    expect(result).toEqual(["2026-03-29T00:00:00.000Z", "2026-03-29T00:30:00.000Z"]);
  });

  it("judges whether a slot fits by elapsed time, not wall-clock time", () => {
    const result = slotsOf(berlin(60, 180), { duration: 90, range: SPRING, now: BEFORE_SPRING });
    expect(result).toEqual([]);
  });

  it("offers each repeated wall-clock time once, at its first occurrence", () => {
    const result = slotsOf(berlin(120, 180), {
      range: day("2026-10-25"),
      now: at("00:00", "2026-10-01"),
    });
    expect(result).toEqual(["2026-10-25T00:00:00.000Z", "2026-10-25T00:30:00.000Z"]);
  });

  it("finds a local Monday inside a UTC Sunday range", () => {
    const rule = general({
      timeZone: "Pacific/Auckland",
      weeklyHours: hours(["1"], [540, 570]),
      openFrom: "2026-01-12",
      openUntil: "2026-01-12",
    });
    const result = slotsOf(rule, {
      range: { start: at("19:00", "2026-01-11"), end: at("21:00", "2026-01-11") },
      now: at("00:00", "2026-01-01"),
    });
    expect(result).toEqual(["2026-01-11T20:00:00.000Z"]);
  });
});
