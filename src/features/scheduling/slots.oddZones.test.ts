import { describe, expect, it } from "vitest";
import type { WeeklyHours } from "@/constants/scheduling";
import { at, general, hours, slotsOf } from "./slotTestRules";

function slotsIn(timeZone: string, weeklyHours: WeeklyHours, from: Date, to: Date): string[] {
  const now = new Date(from.getTime() - 1);
  return slotsOf(general({ timeZone, weeklyHours }), { range: { start: from, end: to }, now });
}

const utc = (date: string, ...times: string[]) => times.map((time) => at(time, date).toISOString());

describe("Lord Howe, whose clock changes by half an hour", () => {
  const slots = (from: Date, to: Date) =>
    slotsIn("Australia/Lord_Howe", hours(["7"], [60, 240]), from, to);

  it("offers the repeated half hour once in autumn", () => {
    expect(slots(at("00:00", "2026-04-04"), at("00:00", "2026-04-06"))).toEqual(
      utc("2026-04-04", "14:00", "14:30", "15:30", "16:00", "16:30", "17:00"),
    );
  });

  it("skips the missing half hour in spring", () => {
    expect(slots(at("00:00", "2026-10-03"), at("00:00", "2026-10-05"))).toEqual(
      utc("2026-10-03", "14:30", "15:00", "15:30", "16:00", "16:30"),
    );
  });
});

describe("Santiago, whose clock changes at midnight", () => {
  const lateAndEarly = { ...hours(["7"], [0, 120]), "6": [{ startMinute: 1320, endMinute: 1440 }] };
  const slots = (from: Date, to: Date) => slotsIn("America/Santiago", lateAndEarly, from, to);

  it("offers the repeated last hour of Saturday once in autumn", () => {
    expect(slots(at("00:00", "2026-04-04"), at("00:00", "2026-04-06"))).toEqual(
      utc("2026-04-05", "01:00", "01:30", "02:00", "02:30", "04:00", "04:30", "05:00", "05:30"),
    );
  });

  it("starts Sunday at one o'clock in spring, when midnight does not exist", () => {
    expect(slots(at("00:00", "2026-09-05"), at("00:00", "2026-09-07"))).toEqual(
      utc("2026-09-06", "02:00", "02:30", "03:00", "03:30", "04:00", "04:30"),
    );
  });
});

describe("Apia", () => {
  it("offers nothing on the Friday it skipped to cross the date line", () => {
    const morningAndLate = hours(["4", "5", "6"], [540, 600], [1380, 1440]);
    const range = [at("12:00", "2011-12-29"), at("12:00", "2011-12-31")] as const;
    expect(slotsIn("Pacific/Apia", morningAndLate, ...range)).toEqual([
      ...utc("2011-12-29", "19:00", "19:30"),
      ...utc("2011-12-30", "09:00", "09:30", "19:00", "19:30"),
      ...utc("2011-12-31", "09:00", "09:30"),
    ]);
  });

  it("offers the repeated hour once when summer time ended", () => {
    const range = [at("00:00", "2021-04-03"), at("00:00", "2021-04-05")] as const;
    expect(slotsIn("Pacific/Apia", hours(["7"], [120, 300]), ...range)).toEqual(
      utc("2021-04-03", "12:00", "12:30", "13:00", "13:30", "15:00", "15:30"),
    );
  });
});
