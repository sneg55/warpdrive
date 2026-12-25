import { eq, sql } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PGBOSS_QUEUE_SCHEDULING_GOOGLE } from "@/constants/jobNames";
import { activities, schedulingBookings } from "@/db/schema";
import { setBoss } from "@/jobs/boss";
import { makeTestDb, type TestDb } from "@/test/db";
import { seedLink } from "../bookingFixtures.test-helpers";
import { inDays, insertBooking as insertRow, signal, typeId } from "../linkFixtures.test-helpers";
import { queueGoogleChange } from "./enqueue";
import { registerGoogleSyncWorker, requeueUnsent } from "./job";
import { moveMeeting, syncMeeting, unavailable } from "./syncFixtures.test-helpers";

let h: TestDb;
let boss: PgBoss;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  boss = new PgBoss({ connectionString: h.url, supervise: false, schedule: false });
  await boss.start();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  unpublishBoss();
  await boss.stop({ graceful: false });
  await h.close();
});

const unpublishBoss = () => Reflect.deleteProperty(globalThis, Symbol.for("warpdrive.jobs.boss"));

async function bookedBeforeTheBoss() {
  unpublishBoss();
  const m = await syncMeeting(h.db, meeting, { videoMode: "none" });
  setBoss(boss);
  return m;
}

describe("the registered google sync worker", () => {
  it("creates a singleton queue that outlives the job's own limit and syncs a change", async () => {
    const m = await bookedBeforeTheBoss();

    await registerGoogleSyncWorker(h.db, boss, m.deps);
    await queueGoogleChange(h.db, m.id, signal);

    await vi.waitFor(async () => expect((await m.now()).booking.googleStatus).toBe("synced"), {
      timeout: 20_000,
      interval: 200,
    });
    expect([...m.calendar.events.keys()]).toEqual([m.eventId]);
    const queue = await boss.getQueue(PGBOSS_QUEUE_SCHEDULING_GOOGLE);
    expect(queue?.policy).toBe("singleton");
    expect(queue?.expireInSeconds).toBeGreaterThan(60);
    await boss.offWork(PGBOSS_QUEUE_SCHEDULING_GOOGLE);
  });

  it("treats a job with no retries left as its final attempt", async () => {
    const m = await bookedBeforeTheBoss();
    m.calendar.failNext("get", unavailable());

    await registerGoogleSyncWorker(h.db, boss, m.deps);
    await boss.send(
      PGBOSS_QUEUE_SCHEDULING_GOOGLE,
      { bookingId: m.id, revision: 0 },
      { singletonKey: m.id, retryLimit: 0 },
    );

    await vi.waitFor(
      async () =>
        expect((await m.now()).booking).toMatchObject({
          googleStatus: "failed",
          googleErrorId: "E_SCHED_013",
        }),
      { timeout: 20_000, interval: 200 },
    );
    await boss.offWork(PGBOSS_QUEUE_SCHEDULING_GOOGLE);
  });
});

describe("the queued jobs", () => {
  it("waits 15 seconds before the first retry and at most 900", async () => {
    await boss.createQueue(PGBOSS_QUEUE_SCHEDULING_GOOGLE, { policy: "singleton" });
    const m = await bookedBeforeTheBoss();

    await queueGoogleChange(h.db, m.id, signal);

    const [job] = await boss.findJobs(PGBOSS_QUEUE_SCHEDULING_GOOGLE, { key: m.id });
    expect(job).toMatchObject({ retryDelay: 15, retryDelayMax: 900, retryBackoff: true });
  });

  it("leaves Google showing the last of two queued changes", async () => {
    await boss.deleteAllJobs(PGBOSS_QUEUE_SCHEDULING_GOOGLE);
    const m = await bookedBeforeTheBoss();
    for (const start of ["2030-01-08T11:00:00.000Z", "2030-01-08T12:00:00.000Z"]) {
      await moveMeeting(h.db, m.activity.id, start);
      await queueGoogleChange(h.db, m.id, signal);
    }

    await registerGoogleSyncWorker(h.db, boss, m.deps);

    await vi.waitFor(
      async () => {
        expect((await m.now()).booking.googleStatus).toBe("synced");
        expect(
          await boss.findJobs(PGBOSS_QUEUE_SCHEDULING_GOOGLE, { key: m.id, queued: true }),
        ).toEqual([]);
      },
      { timeout: 30_000, interval: 200 },
    );
    expect(m.calendar.sends).toEqual(["insert"]);
    expect(m.calendar.events.get(m.eventId)?.start).toEqual(new Date("2030-01-08T12:00:00.000Z"));
    await boss.offWork(PGBOSS_QUEUE_SCHEDULING_GOOGLE);
  });

  it("completes a job whose payload it cannot read, without calling Google", async () => {
    const m = await bookedBeforeTheBoss();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await registerGoogleSyncWorker(h.db, boss, m.deps);
    const id = await boss.send(PGBOSS_QUEUE_SCHEDULING_GOOGLE, { bookingId: m.id });

    await vi.waitFor(
      async () => {
        const [job] = await boss.findJobs(PGBOSS_QUEUE_SCHEDULING_GOOGLE, { id: id ?? "" });
        expect(job?.state).toBe("completed");
      },
      { timeout: 20_000, interval: 200 },
    );
    expect(m.calendar.calls).toEqual([]);
    logged.mockRestore();
    await boss.offWork(PGBOSS_QUEUE_SCHEDULING_GOOGLE);
  });
});

describe("requeueUnsent", () => {
  it("carries on past a booking it cannot queue", async () => {
    const m = await bookedBeforeTheBoss();
    const { link } = await seedLink(h.db, { ownerId: m.host.id, activityTypeId: meeting });
    const base = { linkId: link.id, hostId: m.host.id, typeId: meeting };
    const stuck = await insertRow(h.db, { ...base, dueAt: new Date(inDays(3)) });
    await h.db.execute(
      sql.raw(`CREATE FUNCTION refuse_booking() RETURNS trigger LANGUAGE plpgsql
        AS $$ BEGIN RAISE EXCEPTION 'refused'; END $$;
        CREATE TRIGGER refuse_booking BEFORE UPDATE ON scheduling_bookings
        FOR EACH ROW WHEN (OLD.id = '${stuck.id}') EXECUTE FUNCTION refuse_booking()`),
    );
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await requeueUnsent(h.db, m.host.id, signal);

    expect(result).toEqual({ queued: 1, failed: 1 });
    expect((await m.now()).booking.googleRevision).toBe(1);
    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("jane@");
    logged.mockRestore();
  });

  it("queues the host's future pending or failed bookings and removals", async () => {
    const m = await bookedBeforeTheBoss();
    const { link } = await seedLink(h.db, { ownerId: m.host.id, activityTypeId: meeting });
    const base = { linkId: link.id, hostId: m.host.id, typeId: meeting };
    const future = new Date(inDays(3));
    const failed = await insertRow(h.db, { ...base, dueAt: future, googleStatus: "failed" });
    await insertRow(h.db, { ...base, dueAt: future, googleStatus: "synced" });
    const removal = await insertRow(h.db, { ...base, dueAt: future, status: "cancelled" });
    await insertRow(h.db, {
      ...base,
      dueAt: future,
      status: "cancelled",
      googleStatus: "synced",
    });
    await insertRow(h.db, { ...base, dueAt: new Date(inDays(-3)), googleStatus: "failed" });
    const deleted = await insertRow(h.db, { ...base, dueAt: future, googleStatus: "failed" });
    await h.db
      .update(activities)
      .set({ deletedAt: new Date() })
      .where(eq(activities.id, deleted.activityId));

    const result = await requeueUnsent(h.db, m.host.id, signal);

    expect(result).toEqual({ queued: 4, failed: 0 });
    for (const id of [m.id, failed.id, removal.id, deleted.id]) {
      const queued = await boss.findJobs(PGBOSS_QUEUE_SCHEDULING_GOOGLE, {
        key: id,
        queued: true,
      });
      expect(queued).toHaveLength(1);
      const [row] = await h.db
        .select()
        .from(schedulingBookings)
        .where(eq(schedulingBookings.id, id));
      expect(row).toMatchObject({ googleStatus: "pending", googleErrorId: null });
    }
  });
});
