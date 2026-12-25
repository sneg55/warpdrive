import { describe, expect, it, vi } from "vitest";
import { zonedInstant } from "@/lib/zonedInstant";
import { bookableWindow } from "./slots";
import { general, hours, slotsOf } from "./slotTestRules";

vi.mock("@/lib/zonedInstant", { spy: true });

const now = new Date("2026-07-01T12:00:00.000Z");
const iso = (window: ReturnType<typeof bookableWindow>) =>
  window === null ? null : [window.start.toISOString(), window.end.toISOString()];

describe("bookableWindow", () => {
  it("runs from the minimum notice to the last day ahead, inclusive", () => {
    const rule = general({ minimumNoticeMinutes: 60, daysAhead: 2 });
    expect(iso(bookableWindow(rule, now))).toEqual([
      "2026-07-01T13:00:00.000Z",
      "2026-07-03T12:00:00.001Z",
    ]);
  });

  it("is narrowed by the open dates in the link's zone", () => {
    const rule = general({
      timeZone: "Asia/Tokyo",
      openFrom: "2026-07-05",
      openUntil: "2026-07-06",
    });
    expect(iso(bookableWindow(rule, now))).toEqual([
      "2026-07-04T15:00:00.000Z",
      "2026-07-06T15:00:00.000Z",
    ]);
  });

  it("is empty once the open dates are behind", () => {
    expect(bookableWindow(general({ openUntil: "2026-06-30" }), now)).toBeNull();
  });

  it("spans the offered starts still ahead for a specific link", () => {
    const offeredStarts = [
      new Date("2026-07-09T09:00:00.000Z"),
      new Date("2026-06-30T09:00:00.000Z"),
      new Date("2026-07-02T09:00:00.000Z"),
    ];
    expect(iso(bookableWindow({ kind: "specific", offeredStarts }, now))).toEqual([
      "2026-07-02T09:00:00.000Z",
      "2026-07-09T09:00:00.001Z",
    ]);
    const past = { kind: "specific" as const, offeredStarts: offeredStarts.slice(1, 2) };
    expect(bookableWindow(past, now)).toBeNull();
  });
});

describe("generateSlots outside the window", () => {
  it("does no zone arithmetic for a range the link cannot offer", () => {
    vi.mocked(zonedInstant).mockClear();
    const rule = general({ weeklyHours: hours(["1", "2", "3"], [540, 1020]), daysAhead: 30 });
    const range = {
      start: new Date("2050-01-01T00:00:00.000Z"),
      end: new Date("2050-02-12T00:00:00.000Z"),
    };
    expect(slotsOf(rule, { range, now })).toEqual([]);
    expect(zonedInstant).not.toHaveBeenCalled();
  });
});
