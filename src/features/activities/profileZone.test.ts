import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildActivityPatch, type EditableActivity } from "./activityEditPatch";
import { composeDueAt, isoToZonedParts } from "./activityTime";
import type { CalendarActivity } from "./calendar";
import { moveActivity } from "./calendarDrag";
import { isActivityOverdue } from "./overdue";
import { groupByZonedDay, HOUR_HEIGHT_PX, placeBlock } from "./weekAgenda";

const PROFILE_ZONE = "America/New_York";

function calendarActivity(dueAt: Date): CalendarActivity {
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
  };
}

describe.each(["Asia/Tokyo", "UTC"])("activities for a New York profile in a %s process", (tz) => {
  beforeEach(() => {
    vi.stubEnv("TZ", tz);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("enters a time in the profile zone and reads it back unchanged", () => {
    const { iso, allDay } = composeDueAt("2026-07-15", "21:00", PROFILE_ZONE);
    expect(iso).toBe("2026-07-16T01:00:00.000Z");
    expect(isoToZonedParts(iso, allDay, PROFILE_ZONE)).toEqual({
      date: "2026-07-15",
      time: "21:00",
    });
  });

  it("enters an all-day date in the profile zone and reads the same day back", () => {
    const { iso, allDay } = composeDueAt("2026-07-15", "", PROFILE_ZONE);
    expect(allDay).toBe(true);
    expect(iso).toBe("2026-07-15T04:00:00.000Z");
    expect(isoToZonedParts(iso, allDay, PROFILE_ZONE)).toEqual({ date: "2026-07-15", time: "" });
  });

  it("leaves the stored instant alone when an edit does not touch the date or time", () => {
    const activity: EditableActivity = {
      id: "a1",
      subject: "Call",
      typeId: "t1",
      priority: null,
      dueAtIso: "2026-07-14T15:00:00.000Z",
      allDay: true,
      durationMinutes: null,
      location: null,
      done: false,
    };
    const parts = isoToZonedParts(activity.dueAtIso, activity.allDay, PROFILE_ZONE);
    const patch = buildActivityPatch(
      activity,
      { subject: "Call back", typeId: "t1", priority: "", location: "", ...parts },
      PROFILE_ZONE,
    );
    expect(patch).toEqual({ id: "a1", subject: "Call back" });
  });

  it("groups and places an evening activity on its profile day", () => {
    const dueAt = new Date("2026-07-16T01:00:00.000Z");
    const days = groupByZonedDay(
      [calendarActivity(dueAt)],
      ["2026-07-15", "2026-07-16"],
      PROFILE_ZONE,
    );
    expect(days.get("2026-07-15")).toHaveLength(1);
    expect(days.get("2026-07-16")).toHaveLength(0);
    expect(placeBlock(calendarActivity(dueAt), "2026-07-15", PROFILE_ZONE).topPx).toBe(
      21 * HOUR_HEIGHT_PX,
    );
  });

  it("drags across the spring transition without changing the wall time", () => {
    const moved = moveActivity(
      calendarActivity(new Date("2026-03-07T14:00:00.000Z")),
      { fromIso: "2026-03-07", toIso: "2026-03-08", deltaPx: 0 },
      PROFILE_ZONE,
    );
    expect(moved?.dueAt.toISOString()).toBe("2026-03-08T13:00:00.000Z");
  });

  it("keeps an all-day activity due until its profile day ends", () => {
    const dueAt = new Date("2026-07-15T04:00:00.000Z");
    const lastMinute = new Date("2026-07-16T03:59:00.000Z");
    const nextDay = new Date("2026-07-16T04:00:00.000Z");
    expect(isActivityOverdue(dueAt, true, false, lastMinute, PROFILE_ZONE)).toBe(false);
    expect(isActivityOverdue(dueAt, true, false, nextDay, PROFILE_ZONE)).toBe(true);
  });
});
