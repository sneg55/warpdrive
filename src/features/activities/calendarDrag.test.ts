import { afterEach, describe, expect, it, vi } from "vitest";
import { localZone } from "@/test/localZone";
import type { CalendarActivity } from "./calendar";
import { canResize, type DragStep, moveActivity, resizeActivity } from "./calendarDrag";
import { HOUR_HEIGHT_PX } from "./weekAgenda";

const WED = "2026-07-15";
const FRI = "2026-07-17";

function at(day: number, hour: number, minute = 0): Date {
  return new Date(2026, 6, day, hour, minute);
}

function mk(dueAt: Date, over: Partial<CalendarActivity> = {}): CalendarActivity {
  return {
    id: "a1",
    subject: "Call",
    dueAt,
    allDay: false,
    endAt: null,
    durationMinutes: 60,
    typeKey: "call",
    done: false,
    dealId: null,
    personId: null,
    orgId: null,
    ownerName: null,
    ...over,
  };
}

function step(hours: number, toIso = WED): DragStep {
  return { fromIso: WED, toIso, deltaPx: hours * HOUR_HEIGHT_PX };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("moveActivity", () => {
  it("moves by whole slots within the day and keeps the duration", () => {
    const moved = moveActivity(mk(at(15, 9)), step(2.4), localZone());
    expect(moved?.dueAt).toEqual(at(15, 11));
    expect(moved?.durationMinutes).toBe(60);
  });

  it("snaps an off-slot start to the nearest slot line", () => {
    expect(moveActivity(mk(at(15, 9, 30)), step(1.6), localZone())?.dueAt).toEqual(at(15, 11));
  });

  it("keeps an off-slot start when only the day changes", () => {
    expect(moveActivity(mk(at(15, 9, 50)), step(0.2, FRI), localZone())?.dueAt).toEqual(
      at(17, 9, 50),
    );
  });

  it("crosses days in both directions while changing the time", () => {
    expect(moveActivity(mk(at(15, 9)), step(1, FRI), localZone())?.dueAt).toEqual(at(17, 10));
    expect(moveActivity(mk(at(15, 9)), step(-1, "2026-07-13"), localZone())?.dueAt).toEqual(
      at(13, 8),
    );
  });

  it("changes nothing when dropped back on its own slot", () => {
    expect(moveActivity(mk(at(15, 9)), step(0.3), localZone())).toBeNull();
  });

  it("stops at midnight at either end of the day", () => {
    expect(moveActivity(mk(at(15, 2)), step(-9), localZone())?.dueAt).toEqual(at(15, 0));
    expect(
      moveActivity(mk(at(15, 20), { durationMinutes: 120 }), step(9), localZone())?.dueAt,
    ).toEqual(at(15, 22));
    expect(
      moveActivity(mk(at(15, 20), { durationMinutes: null }), step(9), localZone())?.dueAt,
    ).toEqual(at(15, 23));
  });

  it("does not pull a late activity earlier when only its day changes", () => {
    const late = mk(at(15, 23), { durationMinutes: 120 });
    expect(moveActivity(late, step(0, FRI), localZone())?.dueAt).toEqual(at(17, 23));
  });

  it("carries a stored end along with the start", () => {
    const multiDay = mk(at(15, 9), { endAt: at(16, 10) });
    const moved = moveActivity(multiDay, step(2, FRI), localZone());
    expect(moved?.dueAt).toEqual(at(17, 11));
    expect(moved?.endAt).toEqual(at(18, 12));
  });

  it("keeps a stored end off the next day's midnight, which would draw it on both days", () => {
    const moved = moveActivity(mk(at(15, 9), { endAt: at(15, 10) }), step(20), localZone());
    expect(moved?.dueAt).toEqual(at(15, 22));
    expect(moved?.endAt).toEqual(at(15, 23));
  });

  it("moves an all-day activity between days and ignores vertical travel", () => {
    const allDay = mk(at(15, 0), { allDay: true, durationMinutes: null, endAt: at(16, 0) });
    const moved = moveActivity(allDay, step(5, FRI), localZone());
    expect(moved).toMatchObject({ allDay: true, dueAt: at(17, 0), endAt: at(18, 0) });
    expect(moveActivity(allDay, step(5), localZone())).toBeNull();
  });

  it("keeps the wall-clock time across a daylight saving change", () => {
    vi.stubEnv("TZ", "America/New_York");
    const before = mk(new Date("2026-03-07T14:00:00.000Z"));
    const moved = moveActivity(
      before,
      { fromIso: "2026-03-07", toIso: "2026-03-09", deltaPx: 0 },
      localZone(),
    );
    expect(moved?.dueAt.toISOString()).toBe("2026-03-09T13:00:00.000Z");
  });

  it("never puts the end before a start that daylight saving pushes forward", () => {
    vi.stubEnv("TZ", "America/New_York");
    const early = mk(new Date(2026, 2, 7, 2, 30), {
      durationMinutes: 30,
      endAt: new Date(2026, 2, 7, 3, 0),
    });
    const moved = moveActivity(
      early,
      { fromIso: "2026-03-07", toIso: "2026-03-08", deltaPx: 0 },
      localZone(),
    );
    expect(moved?.endAt?.getTime()).toBeGreaterThanOrEqual(moved?.dueAt.getTime() ?? Infinity);
  });
});

describe("resizeActivity", () => {
  it("measures from the drawn edge when only an end is stored", () => {
    const twoHours = mk(at(15, 9), { durationMinutes: null, endAt: at(15, 11) });
    expect(resizeActivity(twoHours, HOUR_HEIGHT_PX, localZone())).toMatchObject({
      durationMinutes: 180,
      endAt: at(15, 12),
    });
  });

  it("snaps the end to a slot line and leaves the start alone", () => {
    const resized = resizeActivity(mk(at(15, 9)), 1.3 * HOUR_HEIGHT_PX, localZone());
    expect(resized?.dueAt).toEqual(at(15, 9));
    expect(resized?.durationMinutes).toBe(120);
  });

  it("gives an activity without a duration one, measured from its drawn edge", () => {
    const resized = resizeActivity(
      mk(at(15, 9), { durationMinutes: null }),
      HOUR_HEIGHT_PX / 2,
      localZone(),
    );
    expect(resized?.durationMinutes).toBe(60);
  });

  it("shortens no further than the first slot line after the start", () => {
    const long = mk(at(15, 9, 30), { durationMinutes: 150 });
    expect(resizeActivity(long, -9 * HOUR_HEIGHT_PX, localZone())?.durationMinutes).toBe(30);
  });

  it("never lengthens on an upward drag or shortens on a downward one", () => {
    expect(resizeActivity(mk(at(15, 9), { durationMinutes: 30 }), -10, localZone())).toBeNull();
    expect(resizeActivity(mk(at(15, 9), { durationMinutes: 80 }), 2, localZone())).toBeNull();
    expect(resizeActivity(mk(at(15, 9)), 0, localZone())).toBeNull();
  });

  it("stops at the end of the day", () => {
    expect(resizeActivity(mk(at(15, 22)), 9 * HOUR_HEIGHT_PX, localZone())?.durationMinutes).toBe(
      120,
    );
  });

  it("moves a stored end with the edge, keeping it on its own day", () => {
    const untilMidnight = mk(at(15, 22), { durationMinutes: 120, endAt: at(16, 0) });
    expect(resizeActivity(untilMidnight, -HOUR_HEIGHT_PX, localZone())?.endAt).toEqual(at(15, 23));
    const evening = mk(at(15, 22), { endAt: at(15, 23) });
    expect(resizeActivity(evening, 5 * HOUR_HEIGHT_PX, localZone())?.endAt).toEqual(at(15, 23, 59));
  });
});

describe("canResize", () => {
  it("allows timed activities and refuses all-day ones", () => {
    expect(canResize(mk(at(15, 9)), localZone())).toBe(true);
    expect(canResize(mk(at(15, 0), { allDay: true }), localZone())).toBe(false);
  });

  it("refuses an overnight activity, whose drawn edge is not its end", () => {
    const overnight = mk(at(15, 22), { durationMinutes: null, endAt: at(16, 2) });
    expect(canResize(overnight, localZone())).toBe(false);
    expect(canResize(mk(at(15, 9), { endAt: at(16, 10) }), localZone())).toBe(false);
  });
});
