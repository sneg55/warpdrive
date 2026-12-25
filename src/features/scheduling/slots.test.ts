import { describe, expect, it } from "vitest";
import { subtractInterval } from "./slots";
import { at, general, hours, interval, isos, MONDAY, slotsOf } from "./slotTestRules";

describe("generateSlots for a general link", () => {
  it("offers only slots that end inside their window", () => {
    const rule = general({ weeklyHours: hours(["1"], [540, 615]) });
    expect(slotsOf(rule)).toEqual(isos("09:00", "09:30"));
  });

  it("widens a slot by the buffer after it, and lets touching intervals pass", () => {
    const rule = general({ bufferAfterMinutes: 15 });
    const busy = [interval("09:40", "10:00")];
    expect(slotsOf(rule, { busy })).toEqual(isos("10:00", "10:30"));
  });

  it("widens a slot by the buffer before it", () => {
    const rule = general({ bufferBeforeMinutes: 15 });
    const busy = [interval("09:40", "10:00")];
    expect(slotsOf(rule, { busy })).toEqual(isos("09:00", "10:30"));
  });

  it("blocks the slot a zero-length busy interval falls inside or starts", () => {
    const busy = [interval("09:15", "09:15"), interval("10:00", "10:00")];
    expect(slotsOf(general(), { busy })).toEqual(isos("09:30", "10:30"));
  });

  it("drops starts inside the minimum notice and keeps one exactly on it", () => {
    const rule = general({
      weeklyHours: hours(["1"], [690, 750]),
      minimumNoticeMinutes: 240,
    });
    expect(slotsOf(rule, { now: at("08:00") })).toEqual(isos("12:00"));
  });

  it("stops at days ahead times 24 hours, inclusive", () => {
    const rule = general({ weeklyHours: hours(["1", "2"], [540, 720]), daysAhead: 1 });
    expect(slotsOf(rule, { duration: 60, now: at("10:00") })).toEqual([
      ...isos("10:00", "11:00"),
      at("09:00", "2026-07-07").toISOString(),
      at("10:00", "2026-07-07").toISOString(),
    ]);
  });

  it("offers only local dates from openFrom through openUntil", () => {
    const rule = general({
      weeklyHours: hours(["1", "2", "3", "4"], [540, 600]),
      openFrom: "2026-07-07",
      openUntil: "2026-07-08",
    });
    expect(slotsOf(rule, { duration: 60 })).toEqual([
      at("09:00", "2026-07-07").toISOString(),
      at("09:00", "2026-07-08").toISOString(),
    ]);
  });

  it("treats the range as half-open on slot starts", () => {
    expect(slotsOf(general(), { range: interval("09:30", "10:30") })).toEqual(
      isos("09:30", "10:00"),
    );
  });

  it("returns sorted starts without duplicates from overlapping windows", () => {
    const rule = general({ weeklyHours: hours(["1"], [600, 660], [540, 660]) });
    expect(slotsOf(rule, { duration: 60 })).toEqual(isos("09:00", "10:00"));
  });

  it("ends a window at 1440 on the next midnight", () => {
    const rule = general({ weeklyHours: hours(["1"], [1380, 1440]) });
    expect(slotsOf(rule, { duration: 60 })).toEqual(isos("23:00"));
  });
});

describe("generateSlots for a specific link", () => {
  it("offers future, free, in-range starts, sorted and unique", () => {
    const rule = {
      kind: "specific" as const,
      offeredStarts: [
        at("15:00"),
        at("07:00"),
        at("08:00"),
        at("10:00"),
        at("03:17"),
        at("12:00"),
        at("15:00"),
        at("09:00", "2026-07-20"),
      ],
    };
    const result = slotsOf(rule, { now: at("08:00"), busy: [interval("10:15", "10:45")] });
    expect(result).toEqual(isos("12:00", "15:00"));
  });

  it("ignores minimum notice and hours", () => {
    const rule = { kind: "specific" as const, offeredStarts: [at("03:01")] };
    expect(slotsOf(rule, { now: at("03:00", MONDAY) })).toEqual(isos("03:01"));
  });
});

describe("subtractInterval", () => {
  const own = interval("10:00", "11:00");

  it("splits a block that contains the interval", () => {
    expect(subtractInterval([interval("09:00", "12:00")], own)).toEqual([
      interval("09:00", "10:00"),
      interval("11:00", "12:00"),
    ]);
  });

  it("trims blocks that overlap one side", () => {
    const busy = [interval("09:30", "10:30"), interval("10:30", "11:30")];
    expect(subtractInterval(busy, own)).toEqual([
      interval("09:30", "10:00"),
      interval("11:00", "11:30"),
    ]);
  });

  it("removes covered blocks and leaves touching and separate ones", () => {
    const touching = [interval("09:00", "10:00"), interval("11:00", "12:00")];
    const busy = [...touching, interval("10:00", "11:00"), interval("13:00", "14:00")];
    expect(subtractInterval(busy, own)).toEqual([...touching, interval("13:00", "14:00")]);
  });
});
