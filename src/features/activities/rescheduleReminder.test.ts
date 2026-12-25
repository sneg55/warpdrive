import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PGBOSS_QUEUE_ACTIVITY_REMINDER } from "@/constants/jobNames";
import { activities, activityTypes } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { setBoss } from "@/jobs/boss";
import { makeTestDb, type TestDb } from "@/test/db";
import { updateActivity } from "./activityUpdate";
import { createActivity } from "./repo";
import { moveReminder } from "./rescheduleReminder";

const DUE = "2099-03-10T15:00:00.000Z";
const LATER = "2099-03-12T09:30:00.000Z";
const LATER_REMINDER = "2099-03-12T09:20:00.000Z";
const PAST = "2020-01-01T10:00:00.000Z";
const signal = new AbortController().signal;

let ctx: TestDb;
let boss: PgBoss;
let actor: PermSetUser;
let typeId: string;

beforeAll(async () => {
  ctx = await makeTestDb();
  boss = new PgBoss({ connectionString: ctx.url, supervise: false, schedule: false });
  await boss.start();
  await boss.createQueue(PGBOSS_QUEUE_ACTIVITY_REMINDER);
  setBoss(boss);
  const user = await seedUser(ctx.db);
  actor = { id: user.id, type: "admin", isActive: true, groupIds: new Set(), flags: new Set() };
  const [type] = await ctx.db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
  if (type === undefined) throw new Error("activity type 'call' not found");
  typeId = type.id;
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  Reflect.deleteProperty(globalThis, Symbol.for("warpdrive.jobs.boss"));
  await boss.stop({ graceful: false });
  await ctx.close();
});

async function seedActivity(dueAt: string | null): Promise<string> {
  const created = await createActivity(ctx.db, actor, { typeId, subject: "Call", dueAt }, signal);
  if (!created.ok) throw created.error;
  return created.value.id;
}

async function queuedReminderTimes(activityId: string): Promise<string[]> {
  const jobs = await boss.findJobs(PGBOSS_QUEUE_ACTIVITY_REMINDER, {
    key: activityId,
    queued: true,
  });
  return jobs.map((job) => job.startAfter.toISOString());
}

describe("the reminder of an edited activity", () => {
  it("moves to the new due time and drops the old one", async () => {
    const id = await seedActivity(DUE);
    await updateActivity(ctx.db, actor, { id, dueAt: LATER }, signal);
    expect(await queuedReminderTimes(id)).toEqual([LATER_REMINDER]);
  });

  it("is queued when an undated activity gets a due time", async () => {
    const id = await seedActivity(null);
    await updateActivity(ctx.db, actor, { id, dueAt: LATER }, signal);
    expect(await queuedReminderTimes(id)).toEqual([LATER_REMINDER]);
  });

  it("is dropped when the due time is cleared", async () => {
    const id = await seedActivity(DUE);
    await updateActivity(ctx.db, actor, { id, dueAt: null }, signal);
    expect(await queuedReminderTimes(id)).toEqual([]);
  });

  it("is dropped, not sent at once, when the activity moves into the past", async () => {
    const id = await seedActivity(DUE);
    await updateActivity(ctx.db, actor, { id, dueAt: PAST }, signal);
    expect(await queuedReminderTimes(id)).toEqual([]);
  });

  it("is left alone when the edit keeps the due time", async () => {
    const id = await seedActivity(DUE);
    const send = vi.spyOn(boss, "send");
    await updateActivity(ctx.db, actor, { id, subject: "Renamed", dueAt: DUE }, signal);
    expect(send).not.toHaveBeenCalled();
    expect(await queuedReminderTimes(id)).toHaveLength(1);
  });

  it("lets a caller see the failure when it moves the reminder itself", async () => {
    const id = await seedActivity(DUE);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(boss, "send").mockRejectedValueOnce(new Error("queue down"));
    const after = { id, dueAt: new Date(LATER) };
    await expect(moveReminder({ dueAt: new Date(DUE) }, after, signal)).rejects.toThrow(
      "queue down",
    );
    expect(logged).not.toHaveBeenCalled();
  });

  it("does not fail the saved edit when the job queue is unavailable", async () => {
    const id = await seedActivity(DUE);
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(boss, "send").mockRejectedValueOnce(new Error("queue down"));
    const result = await updateActivity(ctx.db, actor, { id, dueAt: LATER }, signal);
    expect(result.ok).toBe(true);
    expect(logged).toHaveBeenCalled();
    const [row] = await ctx.db.select().from(activities).where(eq(activities.id, id));
    expect(row?.dueAt?.toISOString()).toBe(LATER);
  });
});
