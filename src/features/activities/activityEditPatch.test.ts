import { describe, expect, it } from "vitest";
import { localZone } from "@/test/localZone";
import { buildActivityPatch, type EditableActivity } from "./activityEditPatch";
import { composeDueAt, isoToZonedParts } from "./activityTime";

const activity: EditableActivity = {
  id: "a1",
  subject: "Discovery",
  typeId: "t1",
  priority: null,
  dueAtIso: "2026-07-15T14:30:00.000Z",
  allDay: false,
  durationMinutes: 30,
  location: null,
  done: false,
};

function unchangedState() {
  const { date, time } = isoToZonedParts(activity.dueAtIso, activity.allDay, localZone());
  return {
    subject: activity.subject,
    typeId: activity.typeId,
    priority: "",
    date,
    time,
    location: "",
  };
}

describe("isoToZonedParts", () => {
  it("returns blank date/time for a null instant", () => {
    expect(isoToZonedParts(null, false, localZone())).toEqual({ date: "", time: "" });
  });

  it("round-trips through composeDueAtIso back to the same instant", () => {
    const { date, time } = isoToZonedParts(activity.dueAtIso, activity.allDay, localZone());
    expect(date).not.toBe("");
    expect(time).not.toBe("");
  });
});

describe("buildActivityPatch", () => {
  it("returns null when nothing changed", () => {
    expect(buildActivityPatch(activity, unchangedState(), localZone())).toBeNull();
  });

  it("leaves the time out when the form cannot show all of it", () => {
    const withSeconds = { ...activity, dueAtIso: "2026-07-15T14:30:42.000Z" };
    const patch = buildActivityPatch(
      withSeconds,
      { ...unchangedState(), location: "HQ" },
      localZone(),
    );
    expect(patch).toEqual({ id: "a1", location: "HQ" });
  });

  it("includes only the subject when just the subject changed", () => {
    const patch = buildActivityPatch(
      activity,
      { ...unchangedState(), subject: "Renamed" },
      localZone(),
    );
    expect(patch).toEqual({ id: "a1", subject: "Renamed" });
  });

  it("includes priority when it changes from null to a value", () => {
    const patch = buildActivityPatch(
      activity,
      { ...unchangedState(), priority: "high" },
      localZone(),
    );
    expect(patch).toEqual({ id: "a1", priority: "high" });
  });

  it("includes location when it changes from null to a value", () => {
    const patch = buildActivityPatch(
      activity,
      { ...unchangedState(), location: "HQ" },
      localZone(),
    );
    expect(patch).toEqual({ id: "a1", location: "HQ" });
  });

  it("includes dueAt when the date changes", () => {
    const state = unchangedState();
    const patch = buildActivityPatch(activity, { ...state, date: "2026-07-20" }, localZone());
    expect(patch?.id).toBe("a1");
    expect(patch?.dueAt).toMatch(/^2026-07-20T/);
  });
});

describe("all-day activities in the edit modal", () => {
  const allDayActivity: EditableActivity = {
    ...activity,
    dueAtIso: composeDueAt("2026-08-31", "", localZone()).iso,
    allDay: true,
  };

  it("seeds a blank time from an all-day activity", () => {
    expect(isoToZonedParts(allDayActivity.dueAtIso, true, localZone()).time).toBe("");
  });

  it("still seeds the day", () => {
    expect(isoToZonedParts(allDayActivity.dueAtIso, true, localZone()).date).toBe("2026-08-31");
  });

  it("produces no patch when an all-day activity is saved untouched", () => {
    const parts = isoToZonedParts(allDayActivity.dueAtIso, true, localZone());
    const patch = buildActivityPatch(
      allDayActivity,
      {
        typeId: allDayActivity.typeId,
        subject: allDayActivity.subject,
        priority: allDayActivity.priority ?? "",
        date: parts.date,
        time: parts.time,
        location: allDayActivity.location ?? "",
      },
      localZone(),
    );
    expect(patch).toBeNull();
  });

  it("turns an all-day activity into a timed one when a time is typed", () => {
    const patch = buildActivityPatch(
      allDayActivity,
      {
        typeId: allDayActivity.typeId,
        subject: allDayActivity.subject,
        priority: allDayActivity.priority ?? "",
        date: "2026-08-31",
        time: "09:00",
        location: allDayActivity.location ?? "",
      },
      localZone(),
    );
    expect(patch?.allDay).toBe(false);
  });

  it("clears the end and the length when a timed activity becomes all-day", () => {
    const state = { ...unchangedState(), time: "" };
    expect(buildActivityPatch(activity, state, localZone())).toMatchObject({
      allDay: true,
      endAt: null,
      durationMinutes: null,
    });
  });

  it("leaves the end alone when an all-day activity moves to another day", () => {
    const { date, time } = isoToZonedParts(allDayActivity.dueAtIso, true, localZone());
    expect(date).toBe("2026-08-31");
    const state = { ...unchangedState(), date: "2026-09-01", time };
    const patch = buildActivityPatch(allDayActivity, state, localZone());
    expect(patch).toMatchObject({ allDay: true });
    expect(patch).not.toHaveProperty("endAt");
    expect(patch).not.toHaveProperty("durationMinutes");
  });
});
