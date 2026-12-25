import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import { at, bookingRequest, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { cancelBooking, rescheduleBooking } from "./manage";
import { bookedMeeting, rows } from "./manageFixtures.test-helpers";
import type { SchedulingDeps } from "./offered";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await queue.stop();
  await h.close();
});

function latch() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open(), opened };
}

function heldAtGoogle(
  deps: SchedulingDeps,
  until: Promise<void>,
  arrive = () => {},
): SchedulingDeps {
  return {
    ...deps,
    resolveCalendar: async (hostId, abort) => {
      arrive();
      await until;
      return deps.resolveCalendar(hostId, abort);
    },
  };
}

function heldUntilCancelReads(deps: SchedulingDeps) {
  const read = latch();
  const now = () => {
    read.open();
    return deps.now();
  };
  return { reschedule: heldAtGoogle(deps, read.opened), cancel: { now } };
}

function arrivingTogether(deps: SchedulingDeps, count: number): SchedulingDeps {
  const all = latch();
  let waiting = count;
  return heldAtGoogle(deps, all.opened, () => {
    waiting -= 1;
    if (waiting === 0) all.open();
  });
}

describe("managing a booking under concurrency", () => {
  it("leaves a booking cancelled when reschedule and cancel collide", async () => {
    const m = await bookedMeeting(h.db, meeting);
    const gate = heldUntilCancelReads(m.deps);
    const request = { manageToken: m.manageToken, start: at("14:00") };

    const [moved, cancelled] = await Promise.all([
      rescheduleBooking(h.db, gate.reschedule, request, signal),
      cancelBooking(h.db, gate.cancel, m.manageToken, signal),
    ]);

    expect(cancelled).toMatchObject({ ok: true, value: { changed: true } });
    if (!moved.ok) expect(moved.error.id).toBe(ERROR_IDS.SCHED_BOOKING_CANCELLED);
    const stored = await rows(h.db, m.booking.id);
    expect(stored.booking).toMatchObject({ status: "cancelled", cancelledBy: "invitee" });
    expect(stored.activity.deletedAt).not.toBeNull();
    expect(stored.activity.dueAt).toEqual(new Date(at(moved.ok ? "14:00" : "10:00")));
  });

  it("gives a slot to a reschedule or a new booking, never both", async () => {
    const m = await bookedMeeting(h.db, meeting);
    const deps = arrivingTogether(m.deps, 2);
    const request = { manageToken: m.manageToken, start: at("14:00") };
    const other = bookingRequest({ start: at("14:00"), email: "other@example.com" });

    const results = await Promise.all([
      rescheduleBooking(h.db, deps, request, signal),
      book(h.db, deps, m.share.token, other, signal),
    ]);

    expect(results.map((r) => (r.ok ? "won" : r.error.id)).sort()).toEqual([
      ERROR_IDS.SCHED_SLOT_TAKEN,
      "won",
    ]);
    const atSlot = await h.db
      .select()
      .from(activities)
      .where(
        and(
          eq(activities.assigneeId, m.host.id),
          eq(activities.dueAt, new Date(at("14:00"))),
          isNull(activities.deletedAt),
        ),
      );
    expect(atSlot).toHaveLength(1);
  });
});
