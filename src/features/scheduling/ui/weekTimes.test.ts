import { describe, expect, it } from "vitest";
import {
  blockOn,
  dayCells,
  meetingBlockOn,
  mergeBusy,
  overlappingStarts,
  startsRunningInto,
  weekOf,
  weekRange,
} from "./weekTimes";

const TOKYO = "Asia/Tokyo";
const BERLIN = "Europe/Berlin";
const span = (start: string, end: string) => ({ start: new Date(start), end: new Date(end) });
const longAgo = new Date("2020-01-01T00:00:00Z");

describe("weekOf and weekRange", () => {
  it("runs Monday to Sunday, whichever day it is given", () => {
    const week = [
      "2030-01-07",
      "2030-01-08",
      "2030-01-09",
      "2030-01-10",
      "2030-01-11",
      "2030-01-12",
      "2030-01-13",
    ];
    expect(weekOf("2030-01-07")).toEqual(week);
    expect(weekOf("2030-01-13")).toEqual(week);
  });

  it("starts and ends at midnight in the viewer's zone", () => {
    expect(weekRange(weekOf("2030-01-07"), TOKYO)).toEqual({
      from: "2030-01-06T15:00:00.000Z",
      to: "2030-01-13T15:00:00.000Z",
    });
  });
});

describe("dayCells", () => {
  it("gives 48 half hours, each with its instant in the viewer's zone", () => {
    const cells = dayCells("2030-01-08", { zone: TOKYO, now: longAgo, busy: [] });
    expect(cells).toHaveLength(48);
    expect(cells[20]).toEqual({
      minute: 600,
      start: "2030-01-08T01:00:00.000Z",
      state: "free",
    });
  });

  it("marks past and busy half hours", () => {
    const now = new Date("2030-01-08T01:00:00Z");
    const busy = [span("2030-01-08T03:15:00Z", "2030-01-08T04:00:00Z")];
    const states = dayCells("2030-01-08", { zone: TOKYO, now, busy }).map((cell) => cell.state);
    expect(states.slice(19, 28)).toEqual([
      "past",
      "past",
      "free",
      "free",
      "free",
      "busy",
      "busy",
      "free",
      "free",
    ]);
  });

  it("marks the half hour that a meeting without a length falls in", () => {
    const at = "2030-01-08T03:10:00Z";
    const cells = dayCells("2030-01-08", { zone: TOKYO, now: longAgo, busy: [span(at, at)] });
    expect(cells.filter((cell) => cell.state === "busy").map((cell) => cell.minute)).toEqual([720]);
  });

  it("has no instant for half hours the clocks skip", () => {
    const cells = dayCells("2030-03-31", { zone: BERLIN, now: longAgo, busy: [] });
    expect(cells.filter((cell) => cell.start === null).map((cell) => cell.minute)).toEqual([
      120, 150,
    ]);
    expect(cells[4]?.state).toBe("missing");
  });
});

describe("blockOn", () => {
  it("draws a block at its real height, 48px an hour", () => {
    const block = span("2030-01-08T01:00:00Z", "2030-01-08T01:15:00Z");
    expect(blockOn("2030-01-08", TOKYO, block)).toEqual({ topPx: 480, endPx: 492 });
    expect(blockOn("2030-01-09", TOKYO, block)).toBeNull();
  });

  it("splits a block that crosses midnight over both days", () => {
    const night = span("2030-01-08T14:30:00Z", "2030-01-08T16:00:00Z");
    expect(blockOn("2030-01-08", TOKYO, night)).toEqual({ topPx: 23.5 * 48, endPx: 24 * 48 });
    expect(blockOn("2030-01-09", TOKYO, night)).toEqual({ topPx: 0, endPx: 48 });
  });
});

describe("the day the clocks go back", () => {
  const DAY = "2030-10-27";
  const at = (time: string) => `${DAY}T${time}:00.000Z`;

  it("offers the repeated hour once, as its first pass, and goes on after the second", () => {
    const cells = dayCells(DAY, { zone: BERLIN, now: longAgo, busy: [] });
    expect(cells.slice(3, 8).map((cell) => [cell.minute, cell.start])).toEqual([
      [90, "2030-10-26T23:30:00.000Z"],
      [120, at("00:00")],
      [150, at("00:30")],
      [180, at("02:00")],
      [210, at("02:30")],
    ]);
    expect(new Set(cells.map((cell) => cell.start)).size).toBe(48);
  });

  it("draws a busy time that ends at an earlier clock time than it began", () => {
    expect(blockOn(DAY, BERLIN, span(at("00:30"), at("01:15")))).toEqual({
      topPx: 2.5 * 48,
      endPx: 3.25 * 48,
    });
  });

  it("draws a chosen time at its real height through the repeated hour", () => {
    expect(meetingBlockOn(DAY, BERLIN, at("00:30"), 60)).toEqual({
      topPx: 2.5 * 48,
      endPx: 3.5 * 48,
    });
    expect(meetingBlockOn(DAY, BERLIN, at("00:00"), 90)).toEqual({
      topPx: 2 * 48,
      endPx: 3.5 * 48,
    });
  });
});

describe("the day the clocks go forward", () => {
  const NEW_YORK = "America/New_York";
  const DAY = "2027-03-14";
  const HALF_PAST_ONE = `${DAY}T06:30:00.000Z`;

  it.each([
    [30, 3],
    [60, 3.5],
    [120, 4.5],
  ])("draws a chosen 01:30 of %i minutes down to the clock time it ends at", (minutes, endHour) => {
    expect(meetingBlockOn(DAY, NEW_YORK, HALF_PAST_ONE, minutes)).toEqual({
      topPx: 1.5 * 48,
      endPx: endHour * 48,
    });
  });

  it("draws a chosen time and a busy time of the same length alike", () => {
    const end = new Date(Date.parse(HALF_PAST_ONE) + 3_600_000);
    const busy = { start: new Date(HALF_PAST_ONE), end };
    expect(meetingBlockOn(DAY, NEW_YORK, HALF_PAST_ONE, 60)).toEqual(blockOn(DAY, NEW_YORK, busy));
  });

  it("draws a chosen time after the change at its length", () => {
    expect(meetingBlockOn(DAY, NEW_YORK, `${DAY}T07:00:00.000Z`, 60)).toEqual({
      topPx: 3 * 48,
      endPx: 4 * 48,
    });
  });
});

describe("mergeBusy", () => {
  it("joins what overlaps or touches, so nothing is drawn twice", () => {
    const busy = [
      span("2030-01-08T10:00:00Z", "2030-01-08T10:30:00Z"),
      span("2030-01-08T09:00:00Z", "2030-01-08T12:00:00Z"),
      span("2030-01-08T12:00:00Z", "2030-01-08T13:00:00Z"),
      span("2030-01-08T15:00:00Z", "2030-01-08T15:00:00Z"),
    ];
    expect(mergeBusy(busy)).toEqual([
      span("2030-01-08T09:00:00Z", "2030-01-08T13:00:00Z"),
      span("2030-01-08T15:00:00Z", "2030-01-08T15:00:00Z"),
    ]);
  });
});

describe("choices that need a warning", () => {
  const ten = "2030-01-08T10:00:00.000Z";
  const half = "2030-01-08T10:30:00.000Z";
  const eleven = "2030-01-08T11:00:00.000Z";

  it("names both sides of an overlap, not ones that only touch", () => {
    expect(overlappingStarts([ten, half, eleven], 30)).toEqual(new Set());
    expect(overlappingStarts([half, ten], 45)).toEqual(new Set([ten, half]));
  });

  it("finds an overlap past the next start", () => {
    expect(overlappingStarts([ten, half, eleven], 90)).toEqual(new Set([ten, half, eleven]));
  });

  it("finds a start that is free but runs into something busy", () => {
    const busy = [span(half, eleven)];
    expect(startsRunningInto([ten], 30, busy)).toEqual([]);
    expect(startsRunningInto([ten, eleven], 45, busy)).toEqual([ten]);
  });
});
