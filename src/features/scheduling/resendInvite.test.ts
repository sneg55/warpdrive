import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, emailAccounts, schedulingBookings } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";

const harness = vi.hoisted(() => ({ db: null as unknown, actor: null as unknown }));

vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor, db: harness.db }),
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: true }),
}));

import { resendInviteAction } from "./actions";
import { startBoss } from "./bookingFixtures.test-helpers";
import { actorFor, typeId } from "./linkFixtures.test-helpers";
import { bookedMeeting, jobCount, rows, seedDeal } from "./manageFixtures.test-helpers";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  harness.db = h.db;
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await queue.stop();
  await h.close();
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

async function unsent(patch: Partial<typeof schedulingBookings.$inferInsert> = {}) {
  const m = await bookedMeeting(h.db, meeting, {}, { dealId: await seedDeal(h.db) });
  await h.db
    .update(schedulingBookings)
    .set({ googleStatus: "failed", googleErrorId: ERROR_IDS.SCHED_CALENDAR_DENIED, ...patch })
    .where(eq(schedulingBookings.id, m.booking.id));
  const queuedBefore = await jobCount(h.db, m.booking.id);
  harness.actor = actorFor(m.host.id, []);
  return {
    ...m,
    send: () => resendInviteAction({ activityId: m.activity.id }, "t"),
    newJobs: async () => (await jobCount(h.db, m.booking.id)) - queuedBefore,
    bookingNow: async () => (await rows(h.db, m.booking.id)).booking,
  };
}

const refused = (id: string) => ({ ok: false, error: { id } });

const LOCK_WAIT = { timeout: 30_000, interval: 20 };

async function lockWaiters(): Promise<number> {
  const found = await h.pool.query(`
    SELECT count(*)::int AS waiting FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`);
  return Number(found.rows[0]?.waiting);
}

describe("sending a booking's invite again", () => {
  it("queues one job and shows the invite as sending", async () => {
    const { send, newJobs, bookingNow } = await unsent();

    expect(await send()).toEqual({ ok: true, value: { queued: true } });

    expect(await newJobs()).toBe(1);
    expect(await bookingNow()).toMatchObject({ googleStatus: "pending", googleErrorId: null });
  });

  it("queues one job when two people press it at once", async () => {
    const { activity, booking, send, newJobs } = await unsent();

    const held = await h.db.transaction(async (tx) => {
      await tx.select().from(activities).where(eq(activities.id, activity.id)).for("update");
      await tx
        .select()
        .from(schedulingBookings)
        .where(eq(schedulingBookings.id, booking.id))
        .for("update");
      const both = Promise.all([send(), send()]);
      await expect.poll(lockWaiters, LOCK_WAIT).toBe(2);
      return { both };
    });

    expect(await held.both).toEqual(
      expect.arrayContaining([
        { ok: true, value: { queued: true } },
        { ok: true, value: { queued: false } },
      ]),
    );
    expect(await newJobs()).toBe(1);
  });

  it.each(["pending", "synced"] as const)("queues nothing while it is %s", async (googleStatus) => {
    const { send, newJobs, bookingNow } = await unsent({ googleStatus });

    expect(await send()).toEqual({ ok: true, value: { queued: false } });

    expect(await newJobs()).toBe(0);
    expect((await bookingNow()).googleStatus).toBe(googleStatus);
  });

  it("is refused to a colleague who sees the activity but may not edit it", async () => {
    const { send, newJobs } = await unsent();
    harness.actor = actorFor((await seedUser(h.db)).id, []);

    expect(await send()).toMatchObject(refused(ERROR_IDS.PERM_DENIED));
    expect(await newJobs()).toBe(0);
  });

  it("works for a colleague who may edit, without a calendar of their own", async () => {
    const { send, newJobs } = await unsent();
    harness.actor = actorFor((await seedUser(h.db)).id, ["activity.edit_any"]);

    expect(await send()).toEqual({ ok: true, value: { queued: true } });
    expect(await newJobs()).toBe(1);
  });

  it("is refused while the host's calendar is not connected", async () => {
    const { host, send, newJobs, bookingNow } = await unsent();
    await h.db
      .update(emailAccounts)
      .set({ status: "disconnected" })
      .where(eq(emailAccounts.userId, host.id));

    expect(await send()).toMatchObject(refused(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED));
    expect(await newJobs()).toBe(0);
    expect((await bookingNow()).googleStatus).toBe("failed");
  });

  it("is refused once the meeting has started", async () => {
    const { activity, send, newJobs, bookingNow } = await unsent();
    await h.db
      .update(activities)
      .set({ dueAt: new Date(Date.now() - 60_000) })
      .where(eq(activities.id, activity.id));

    expect(await send()).toMatchObject(refused(ERROR_IDS.SCHED_BOOKING_STARTED));
    expect(await newJobs()).toBe(0);
    expect((await bookingNow()).googleStatus).toBe("failed");
  });

  it("is refused for a cancelled booking", async () => {
    const { send, newJobs } = await unsent({ status: "cancelled", cancelledBy: "invitee" });

    expect(await send()).toMatchObject(refused(ERROR_IDS.SCHED_BOOKING_NOT_FOUND));
    expect(await newJobs()).toBe(0);
  });

  it("does not tell a hidden activity from a deleted one", async () => {
    const hidden = await bookedMeeting(h.db, meeting);
    const { activity, send } = await unsent();
    await h.db
      .update(activities)
      .set({ deletedAt: new Date() })
      .where(eq(activities.id, activity.id));
    const deleted = await send();

    harness.actor = actorFor((await seedUser(h.db)).id, []);
    expect(await resendInviteAction({ activityId: hidden.activity.id }, "t")).toEqual(deleted);
    expect(deleted).toEqual(refused(ERROR_IDS.ACTIVITY_NOT_FOUND));
  });

  it("refuses an id that is not one", async () => {
    await unsent();
    expect(await resendInviteAction({ activityId: "nope" }, "t")).toMatchObject(
      refused(ERROR_IDS.SCHED_INPUT_INVALID),
    );
  });
});
