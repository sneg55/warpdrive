import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { activities, deals } from "@/db/schema";
import { recomputeDealActivityDates } from "@/features/activities/nextActivity";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import { at, bookingRequest, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { rows } from "./manageFixtures.test-helpers";
import { deletions, meetingOnRecords } from "./recordDeletion.test-helpers";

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

async function someoneWaitsForALock() {
  await vi.waitFor(
    async () => {
      const waiting = await h.pool.query(
        "SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'",
      );
      expect(waiting.rowCount).toBeGreaterThan(0);
    },
    { timeout: 10_000, interval: 20 },
  );
}

describe("deleting a deal while its meeting is being written", () => {
  it("waits for an edit of the meeting instead of deadlocking with it", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    let deletion: Promise<{ ok: boolean }> | undefined;

    await h.db.transaction(async (tx) => {
      await tx.select().from(activities).where(eq(activities.id, m.activity.id)).for("update");
      deletion = deletions["a deal"].run(h.db, m);
      await someoneWaitsForALock();
      await recomputeDealActivityDates(tx, m.dealId, signal);
    });

    expect(await deletion).toMatchObject({ ok: true });
    expect((await rows(h.db, m.booking.id)).activity.dealId).toBeNull();
  });

  it("unlinks a meeting booked just before the deal goes", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const request = bookingRequest({ start: at("14:00") });
    let deletion: Promise<{ ok: boolean }> | undefined;

    const late = await h.db.transaction(async (tx) => {
      const booked = await book(tx, m.deps, m.share.token, request, signal);
      deletion = deletions["a deal"].run(h.db, m);
      await someoneWaitsForALock();
      return booked;
    });

    expect(await deletion).toMatchObject({ ok: true });
    if (!late.ok) throw late.error;
    expect(late.value.activity.dealId).toBe(m.dealId);
    expect((await rows(h.db, late.value.booking.id)).activity.dealId).toBeNull();
  });

  it("does not link a new meeting to a deal that is being deleted", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const request = bookingRequest({ start: at("15:00") });
    let booking: ReturnType<typeof book> | undefined;

    await h.db.transaction(async (tx) => {
      await tx.update(deals).set({ deletedAt: new Date() }).where(eq(deals.id, m.dealId));
      booking = book(h.db, m.deps, m.share.token, request, signal);
      await someoneWaitsForALock();
    });

    const booked = await booking;
    expect(booked).toMatchObject({ ok: true, value: { activity: { dealId: null } } });
  });
});
