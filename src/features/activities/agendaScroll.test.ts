import { describe, expect, it } from "vitest";
import { localZone } from "@/test/localZone";
import { DEFAULT_START_HOUR, initialScrollHour } from "./agendaScroll";
import type { CalendarActivity } from "./calendar";

function activity(over: Partial<CalendarActivity> & { id: string }): CalendarActivity {
  return {
    subject: over.id,
    dueAt: new Date(2026, 7, 24, 9, 0),
    allDay: false,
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

describe("initialScrollHour", () => {
  it("opens on the working day rather than midnight when there is nothing earlier", () => {
    expect(initialScrollHour([], localZone())).toBe(DEFAULT_START_HOUR);
  });

  it("does not scroll past the working day just because the first activity is late", () => {
    const late = activity({ id: "a", dueAt: new Date(2026, 7, 24, 15, 0) });
    expect(initialScrollHour([late], localZone())).toBe(DEFAULT_START_HOUR);
  });

  it("opens earlier when an activity would otherwise sit above the fold", () => {
    const early = activity({ id: "a", dueAt: new Date(2026, 7, 24, 6, 30) });
    const later = activity({ id: "b", dueAt: new Date(2026, 7, 24, 11, 0) });
    expect(initialScrollHour([early, later], localZone())).toBe(6);
  });

  it("ignores an all-day activity, which is stored at midnight and shown in its own lane", () => {
    const offsite = activity({ id: "a", allDay: true, dueAt: new Date(2026, 7, 24, 0, 0) });
    expect(initialScrollHour([offsite], localZone())).toBe(DEFAULT_START_HOUR);
  });
});
