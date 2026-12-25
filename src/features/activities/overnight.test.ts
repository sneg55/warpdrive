import { describe, expect, it } from "vitest";
import { layoutTimed } from "./agendaLayout";
import type { CalendarActivity } from "./calendar";
import { canResize, moveActivity, resizeActivity } from "./calendarDrag";
import { groupByZonedDay, HOUR_HEIGHT_PX, placeBlock } from "./weekAgenda";

const NEW_YORK = "America/New_York";
const WED = "2026-07-15";
const THU = "2026-07-16";
const FRI = "2026-07-17";
const SAT = "2026-07-18";
const DAYS = [WED, THU, FRI, SAT];

function timed(dueAt: string, over: Partial<CalendarActivity> = {}): CalendarActivity {
  return {
    id: "a1",
    subject: "Call",
    dueAt: new Date(dueAt),
    allDay: false,
    endAt: null,
    durationMinutes: null,
    typeKey: "call",
    done: false,
    dealId: null,
    personId: null,
    orgId: null,
    ownerName: null,
    ...over,
  };
}

const TEN_IN_THE_EVENING = "2026-07-16T02:00:00Z";
const withLength = timed(TEN_IN_THE_EVENING, { durationMinutes: 240 });
const withEnd = timed(TEN_IN_THE_EVENING, { endAt: new Date("2026-07-16T06:00:00Z") });

function hoursOn(a: CalendarActivity, day: string): [number, number] {
  const { topPx, heightPx } = placeBlock(a, day, NEW_YORK);
  return [topPx / HOUR_HEIGHT_PX, (topPx + heightPx) / HOUR_HEIGHT_PX];
}

function drawnOn(a: CalendarActivity): string[] {
  const grouped = groupByZonedDay([a], DAYS, NEW_YORK);
  return DAYS.filter((day) => grouped.get(day)?.length === 1);
}

describe.each([
  ["a length only", withLength],
  ["a stored end", withEnd],
])("a call from 22:00 to 02:00 with %s", (_name, call) => {
  it("runs to the bottom of its first day and from the top of its last", () => {
    expect(drawnOn(call)).toEqual([WED, THU]);
    expect(hoursOn(call, WED)).toEqual([22, 24]);
    expect(hoursOn(call, THU)).toEqual([0, 2]);
  });

  it("shares its last day's lanes with what overlaps it there, not at 22:00", () => {
    const early = timed("2026-07-16T05:00:00Z", { id: "b", durationMinutes: 60 });
    const late = timed("2026-07-17T02:00:00Z", { id: "c", durationMinutes: 60 });
    const { placements } = layoutTimed([call, early, late], THU, NEW_YORK);

    expect(placements.map((p) => [p.activity.id, p.widthPct])).toEqual([
      ["a1", 50],
      ["b", 50],
      ["c", 100],
    ]);
  });

  it.each([
    ["first", WED, THU],
    ["last", THU, FRI],
  ])("moves by its real start when its %s day's block is dragged", (_, fromIso, toIso) => {
    const step = { fromIso, toIso, deltaPx: -3 * HOUR_HEIGHT_PX };
    expect(moveActivity(call, step, NEW_YORK)?.dueAt).toEqual(new Date("2026-07-16T23:00:00Z"));
  });

  it("can be moved later in the evening", () => {
    const step = { fromIso: WED, toIso: WED, deltaPx: HOUR_HEIGHT_PX };
    expect(moveActivity(call, step, NEW_YORK)?.dueAt).toEqual(new Date("2026-07-16T03:00:00Z"));
  });

  it("has no edge to resize, because the bottom of the day is not its end", () => {
    expect(canResize(call, NEW_YORK)).toBe(false);
  });
});

it("fills the days in between", () => {
  const conference = timed("2026-07-15T13:00:00Z", { endAt: new Date("2026-07-17T21:00:00Z") });

  expect(drawnOn(conference)).toEqual([WED, THU, FRI]);
  expect(hoursOn(conference, WED)).toEqual([9, 24]);
  expect(hoursOn(conference, THU)).toEqual([0, 24]);
  expect(hoursOn(conference, FRI)).toEqual([0, 17]);
});

it("keeps the minimum height for a few minutes after midnight", () => {
  const call = timed("2026-07-16T03:45:00Z", { durationMinutes: 20 });
  expect(hoursOn(call, THU)).toEqual([0, 0.5]);
});

it("stays on one day, down to its bottom, when a length ends at midnight", () => {
  const call = timed(TEN_IN_THE_EVENING, { durationMinutes: 120 });
  expect(drawnOn(call)).toEqual([WED]);
  expect(hoursOn(call, WED)).toEqual([22, 24]);
  expect(canResize(call, NEW_YORK)).toBe(true);
});

describe("on the days a clock changes in New York", () => {
  it.each<[string, string, number, string, [number, number]]>([
    ["over the skipped hour", "2026-03-08T06:00:00Z", 120, "2026-03-08", [1, 4]],
    ["over the repeated hour", "2026-11-01T04:00:00Z", 180, "2026-11-01", [0, 2]],
    ["into the skipped hour", "2026-03-08T03:00:00Z", 300, "2026-03-08", [0, 4]],
    ["into the repeated hour", "2026-11-01T02:00:00Z", 300, "2026-11-01", [0, 2]],
  ])("ends %s at the time the clock shows", (_, dueAt, durationMinutes, day, hours) => {
    expect(hoursOn(timed(dueAt, { durationMinutes }), day)).toEqual(hours);
  });

  it("resizes to the slot line it was dragged to", () => {
    const call = timed("2026-03-08T06:00:00Z", { durationMinutes: 120 });
    const longer = resizeActivity(call, HOUR_HEIGHT_PX, NEW_YORK);

    expect(longer?.durationMinutes).toBe(180);
    expect(longer === null ? null : hoursOn(longer, "2026-03-08")).toEqual([1, 5]);
  });
});

it("resizes a start stored with seconds by whole slots", () => {
  const call = timed("2026-07-15T14:00:42Z", { durationMinutes: 60 });
  expect(resizeActivity(call, HOUR_HEIGHT_PX, NEW_YORK)?.durationMinutes).toBe(120);
});
