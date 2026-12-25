import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { zonedYmd } from "@/lib/zonedDay";
import { localZone } from "@/test/localZone";
import { composeDueAtIso } from "./activityTime";
import type { CalendarActivity } from "./calendar";
import { groupByZonedDay, HOUR_HEIGHT_PX, placeBlock, slotDateTime } from "./weekAgenda";

function mkActivity(id: string, dueAt: Date): CalendarActivity {
  return {
    id,
    subject: `Activity ${id}`,
    dueAt,
    allDay: false,
    durationMinutes: 60,
    typeKey: "call",
    done: false,
    dealId: null,
    personId: null,
    orgId: null,
    ownerName: null,
  };
}

describe("weekAgenda", () => {
  it("places a 09:30 60-min block at the right offset + height", () => {
    const p = placeBlock(new Date(2026, 6, 15, 9, 30), 60, localZone());
    expect(p.topPx).toBe(9.5 * HOUR_HEIGHT_PX);
    expect(p.heightPx).toBe(HOUR_HEIGHT_PX);
  });

  it("gives a null-duration block a minimum half-hour height", () => {
    expect(placeBlock(new Date(2026, 6, 15, 9, 0), null, localZone()).heightPx).toBe(
      HOUR_HEIGHT_PX / 2,
    );
  });

  it("scales height for a multi-hour duration (3h meeting spans 3 hour-lanes)", () => {
    expect(placeBlock(new Date(2026, 6, 15, 13, 0), 180, localZone()).heightPx).toBe(
      HOUR_HEIGHT_PX * 3,
    );
  });

  it("places overlapping activities independently: each block's position depends only on its own dueAt/duration", () => {
    const first = placeBlock(new Date(2026, 6, 15, 9, 0), 45, localZone());
    const second = placeBlock(new Date(2026, 6, 15, 9, 15), 60, localZone());
    expect(first).toEqual({ topPx: 9 * HOUR_HEIGHT_PX, heightPx: 0.75 * HOUR_HEIGHT_PX });
    expect(second).toEqual({ topPx: 9.25 * HOUR_HEIGHT_PX, heightPx: HOUR_HEIGHT_PX });
    expect(second.topPx).toBeLessThan(first.topPx + first.heightPx);
  });

  it("slotDateTime returns the clicked day + zero-padded hour", () => {
    expect(slotDateTime("2026-07-15", 14)).toEqual({ date: "2026-07-15", time: "14:00" });
  });

  it("slotDateTime zero-pads single-digit hours", () => {
    expect(slotDateTime("2026-07-15", 5)).toEqual({ date: "2026-07-15", time: "05:00" });
  });

  it("buckets a multi-day activity into every day its start->end span covers", () => {
    const acts: CalendarActivity[] = [
      {
        id: "m",
        subject: "Conference",
        dueAt: new Date("2026-06-30T09:00:00Z"),
        allDay: false,
        endAt: new Date("2026-07-02T17:00:00Z"),
        durationMinutes: null,
        typeKey: "meeting",
        done: false,
        dealId: null,
        personId: null,
        orgId: null,
        ownerName: null,
      },
    ];
    const days = ["2026-06-30", "2026-07-01", "2026-07-02", "2026-07-03"];
    const grouped = groupByZonedDay(acts, days, "UTC");
    expect(grouped.get("2026-06-30")?.map((a) => a.id)).toEqual(["m"]);
    expect(grouped.get("2026-07-01")?.map((a) => a.id)).toEqual(["m"]);
    expect(grouped.get("2026-07-02")?.map((a) => a.id)).toEqual(["m"]);
    expect(grouped.get("2026-07-03") ?? []).toEqual([]);
  });
});

describe("weekAgenda under a non-UTC timezone", () => {
  const dayIsos = ["2026-07-13", "2026-07-14", "2026-07-15", "2026-07-16", "2026-07-17"];

  beforeAll(() => {
    vi.stubEnv("TZ", "America/New_York");
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("READ: an activity whose UTC instant falls on the next UTC day is bucketed under its LOCAL day", () => {
    const dueAt = new Date("2026-07-16T02:00:00.000Z");
    expect(zonedYmd(dueAt, localZone())).toBe("2026-07-15");

    const grouped = groupByZonedDay([mkActivity("evening-call", dueAt)], dayIsos, localZone());
    expect(grouped.get("2026-07-15")?.map((a) => a.id)).toEqual(["evening-call"]);
    expect(grouped.get("2026-07-16")?.map((a) => a.id)).toEqual([]);

    const { topPx } = placeBlock(dueAt, 60, localZone());
    expect(topPx).toBe(22 * HOUR_HEIGHT_PX);
  });

  it("WRITE: clicking the Wed 22:00 empty slot creates a dueAt that re-buckets to the SAME local day", () => {
    const slot = slotDateTime("2026-07-15", 22);
    expect(slot).toEqual({ date: "2026-07-15", time: "22:00" });

    const createdIso = composeDueAtIso(slot.date, slot.time, localZone());
    expect(createdIso).not.toBeNull();
    const dueAt = new Date(createdIso as string);

    const grouped = groupByZonedDay([mkActivity("created", dueAt)], dayIsos, localZone());
    expect(grouped.get("2026-07-15")?.map((a) => a.id)).toEqual(["created"]);
    expect(grouped.get("2026-07-16")?.map((a) => a.id)).toEqual([]);
  });
});
