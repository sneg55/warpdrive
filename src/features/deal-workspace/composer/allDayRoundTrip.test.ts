import { describe, expect, test } from "vitest";
import { composeDueAt, isoToZonedParts } from "@/features/activities/activityTime";
import { localZone } from "@/test/localZone";

describe("time round trip", () => {
  test("a blank time comes back blank", () => {
    const saved = composeDueAt("2026-08-31", "", localZone());
    const reopened = isoToZonedParts(saved.iso, saved.allDay, localZone());
    expect(reopened.date).toBe("2026-08-31");
    expect(reopened.time).toBe("");
  });

  test("a real time comes back unchanged", () => {
    const saved = composeDueAt("2026-08-31", "14:30", localZone());
    const reopened = isoToZonedParts(saved.iso, saved.allDay, localZone());
    expect(reopened).toEqual({ date: "2026-08-31", time: "14:30" });
  });

  test("a deliberately chosen midnight comes back as midnight", () => {
    const saved = composeDueAt("2026-08-31", "00:00", localZone());
    const reopened = isoToZonedParts(saved.iso, saved.allDay, localZone());
    expect(reopened).toEqual({ date: "2026-08-31", time: "00:00" });
  });

  test("no date at all comes back empty", () => {
    expect(isoToZonedParts(null, false, localZone())).toEqual({ date: "", time: "" });
  });
});
