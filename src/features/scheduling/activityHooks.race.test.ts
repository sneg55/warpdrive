import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { PGBOSS_QUEUE_ACTIVITY_REMINDER } from "@/constants/jobNames";
import { deleteActivity } from "@/features/activities/activityDelete";
import { updateActivity } from "@/features/activities/activityUpdate";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { cancelBooking, rescheduleBooking } from "./manage";
import { bookedMeeting, jobCount, rows, seedDeal } from "./manageFixtures.test-helpers";

const LOCK_WAIT = { timeout: 30_000, interval: 20 };

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  await queue.boss.createQueue(PGBOSS_QUEUE_ACTIVITY_REMINDER);
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await queue.stop();
  await h.close();
});

async function lockWaiters(): Promise<number> {
  const found = await h.pool.query(`
    SELECT count(*)::int AS waiting FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`);
  return Number(found.rows[0]?.waiting);
}

async function made() {
  const dealId = await seedDeal(h.db);
  const m = await bookedMeeting(h.db, meeting, {}, { dealId });
  const actor: PermSetUser = {
    id: m.host.id,
    type: "admin",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
  };
  const move = () =>
    rescheduleBooking(h.db, m.deps, { manageToken: m.manageToken, start: at("14:00") }, signal);
  const cancel = () => cancelBooking(h.db, m.deps, m.manageToken, signal);
  const edit = (patch: { dueAt?: string; endAt?: string }) =>
    updateActivity(h.db, actor, { id: m.activity.id, ...patch }, signal);
  const remove = () => deleteActivity(h.db, actor, m.activity.id, signal);
  return { ...m, dealId, move, cancel, edit, remove };
}

async function overlapping<A, B>(
  dealId: string,
  invitee: () => Promise<A>,
  owner: () => Promise<B>,
): Promise<[A, B]> {
  const held = await h.db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM deals WHERE id = ${dealId} FOR UPDATE`);
    const first = invitee();
    await expect.poll(lockWaiters, LOCK_WAIT).toBe(1);
    const second = owner();
    await expect.poll(lockWaiters, LOCK_WAIT).toBe(2);
    return { both: Promise.all([first, second]) };
  });
  return held.both;
}

describe("an owner's write that overlaps an invitee's", () => {
  it("queues a job for the old start when the owner saves it back", async () => {
    const m = await made();

    const [moved, edited] = await overlapping(m.dealId, m.move, () =>
      m.edit({ dueAt: at("10:00") }),
    );

    expect([moved.ok, edited.ok]).toEqual([true, true]);
    const stored = await rows(h.db, m.booking.id);
    expect(stored.activity.dueAt).toEqual(new Date(at("10:00")));
    expect(stored.booking.googleStatus).toBe("pending");
    expect(await jobCount(h.db, m.booking.id)).toBe(3);
  });

  it("refuses an end that is before the start the invitee just chose", async () => {
    const m = await made();

    const [, edited] = await overlapping(m.dealId, m.move, () => m.edit({ endAt: at("11:30") }));

    expect(edited).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.ACTIVITY_END_BEFORE_START },
    });
    expect((await rows(h.db, m.booking.id)).activity).toMatchObject({
      dueAt: new Date(at("14:00")),
      endAt: null,
    });
  });

  it.each(["edit", "delete"] as const)("answers not found to an %s after a cancel", async (how) => {
    const m = await made();
    const owner = how === "edit" ? () => m.edit({ dueAt: at("11:00") }) : m.remove;

    const [, owned] = await overlapping<unknown, unknown>(m.dealId, m.cancel, owner);

    expect(owned).toMatchObject({ ok: false, error: { id: ERROR_IDS.ACTIVITY_NOT_FOUND } });
    const stored = await rows(h.db, m.booking.id);
    expect(stored.activity.dueAt).toEqual(new Date(at("10:00")));
    expect(stored.booking.cancelledBy).toBe("invitee");
    expect(await jobCount(h.db, m.booking.id)).toBe(2);
  });
});
