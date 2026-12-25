import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import { expect, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { PGBOSS_QUEUE_ACTIVITY_REMINDER } from "@/constants/jobNames";
import type { Db } from "@/db/client";
import { notifications, schedulingShares } from "@/db/schema";
import { getBoss } from "@/jobs/boss";
import { resetRateLimitsForTest } from "@/server/rateLimitGuard";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { book } from "./book";
import { bookingRequest, NOW, seedHost, seedLink, startBoss } from "./bookingFixtures.test-helpers";
import { createFakeCalendar } from "./calendarFake.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { seam } from "./publicSeam.test-helpers";
import { newToken } from "./token";

export const DAY_QUERY = "from=2030-01-08T00:00:00.000Z&to=2030-01-09T00:00:00.000Z";

export async function publicWorld() {
  const testDb = await makeTestDb();
  const jobs = await startBoss(testDb.url);
  await jobs.boss.createQueue(PGBOSS_QUEUE_ACTIVITY_REMINDER);
  seam.db = testDb.db;
  return {
    db: testDb.db,
    pool: testDb.pool,
    meetingTypeId: await typeId(testDb.db),
    close: async () => {
      await jobs.stop();
      await testDb.close();
    },
  };
}

export function freshRequestState() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  resetRateLimitsForTest();
  const calendar = createFakeCalendar();
  seam.calendar = calendar;
  return calendar;
}

export async function openLink(
  db: Db,
  activityTypeId: string,
  patch: Partial<Parameters<typeof seedLink>[1]> = {},
  target: { dealId?: string; personId?: string } = {},
) {
  const host = await seedHost(db);
  const { link } = await seedLink(db, { ownerId: host.id, activityTypeId, ...patch });
  const token = newToken();
  await db.insert(schedulingShares).values({ ...target, linkId: link.id, token });
  return { host, link, token };
}

export async function bookedLink(
  db: Db,
  activityTypeId: string,
  patch: Partial<Parameters<typeof seedLink>[1]> = {},
  target: { dealId?: string; personId?: string } = {},
) {
  const opened = await openLink(db, activityTypeId, patch, target);
  const calendar = seam.calendar as ReturnType<typeof createFakeCalendar>;
  const deps = { resolveCalendar: () => Promise.resolve(ok(calendar)), now: () => new Date() };
  const made = await book(db, deps, opened.token, bookingRequest(), signal);
  if (!made.ok) throw made.error;
  const { booking, activity } = made.value;
  return { ...opened, booking, activity, manageToken: booking.manageToken };
}

export const context = (token: string) => ({ params: Promise.resolve({ token }) });

export function getFrom(ip: string, query = DAY_QUERY): Request {
  return new Request(`http://localhost/api/booking?${query}`, {
    headers: { "x-forwarded-for": ip },
  });
}

export function postFrom(ip: string, body: unknown, contentType = "application/json"): Request {
  return new Request("http://localhost/api/booking", {
    method: "POST",
    headers: { "x-forwarded-for": ip, "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

export async function answered(response: Response) {
  expect(response.headers.get("cache-control")).toContain("no-store");
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) as Record<string, unknown> };
}

export const refusal = (id: string) => ({ ok: false, error: { id } });

export function stringsOf(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(stringsOf);
}

export async function notifiedEvents(db: Db, userId: string): Promise<unknown[]> {
  const rows = await db.select().from(notifications);
  return rows
    .filter((row) => row.userId === userId)
    .map((row): unknown => Reflect.get(Object(row.payload), "event"));
}

export function onReminderSend(answer: () => Promise<string>) {
  const boss = getBoss();
  if (boss === null) throw new AppError(ERROR_IDS.JOBS_BOSS_MISSING, "pg-boss is not running");
  const send = boss.send.bind(boss) as (...args: unknown[]) => Promise<string | null>;
  const intercept = (...args: unknown[]) =>
    args[0] === PGBOSS_QUEUE_ACTIVITY_REMINDER ? answer() : send(...args);
  return vi.spyOn(boss, "send").mockImplementation(intercept);
}

export const never = () => new Promise<never>(() => undefined);

export async function holdingNotifications<T>(pool: Pool, run: () => Promise<T>): Promise<T> {
  const holder = await pool.connect();
  try {
    await holder.query("BEGIN");
    await holder.query("LOCK TABLE notifications IN ACCESS EXCLUSIVE MODE");
    return await run();
  } finally {
    await holder.query("ROLLBACK");
    holder.release();
  }
}

export async function queuedReminders(db: Db, activityId: string): Promise<string[]> {
  const result = await db.execute(sql`
    SELECT start_after FROM pgboss.job
    WHERE name = ${PGBOSS_QUEUE_ACTIVITY_REMINDER} AND state = 'created'
      AND data->>'activityId' = ${activityId}`);
  return result.rows.map((row) => new Date(row.start_after as string).toISOString());
}
