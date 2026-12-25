import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { PgBoss } from "pg-boss";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { PGBOSS_QUEUE_SCHEDULING_GOOGLE } from "@/constants/jobNames";
import type { Db } from "@/db/client";
import {
  activities,
  permissionSets,
  schedulingBookings,
  schedulingLinks,
  schedulingShares,
} from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { setBoss } from "@/jobs/boss";
import { ok } from "@/types/result";
import type { BookingRequest } from "./bookingRequest";
import { createFakeCalendar } from "./calendarFake.test-helpers";
import { connectCalendar } from "./linkFixtures.test-helpers";
import type { SchedulingDeps } from "./offered";

export const NOW = new Date("2030-01-07T08:00:00.000Z");
export const at = (time: string, day = "08") => `2030-01-${day}T${time}:00.000Z`;

const allDay = [{ startMinute: 540, endMinute: 1020 }];
const everyDay = {
  1: allDay,
  2: allDay,
  3: allDay,
  4: allDay,
  5: allDay,
  6: allDay,
  7: allDay,
};

function present<T>(row: T | undefined): T {
  if (row === undefined) {
    throw new AppError(ERROR_IDS.DB_INSERT_FAILED, "booking fixture returned no row");
  }
  return row;
}

export async function seedHost(
  db: Db,
  flags: Record<string, boolean> = { "activity.create": true },
) {
  const [set] = await db.insert(permissionSets).values({ name: randomUUID(), flags }).returning();
  const user = await seedUser(db, { permissionSetId: present(set).id });
  await connectCalendar(db, user.id);
  return user;
}

export async function seedShare(
  db: Db,
  linkId: string,
  target: { dealId?: string; personId?: string } = {},
) {
  const token = randomUUID();
  const [share] = await db
    .insert(schedulingShares)
    .values({ ...target, linkId, token })
    .returning();
  return present(share);
}

export async function seedLink(
  db: Db,
  a: Partial<typeof schedulingLinks.$inferInsert> & { ownerId: string; activityTypeId: string },
) {
  const [row] = await db
    .insert(schedulingLinks)
    .values({
      kind: "general",
      meetingName: "Intro call",
      timeZone: "UTC",
      weeklyHours: everyDay,
      ...a,
    })
    .returning();
  const link = present(row);
  const share = await seedShare(db, link.id);
  return { link, share, token: share.token };
}

export function bookingRequest(patch: Partial<BookingRequest> = {}): BookingRequest {
  return {
    start: at("10:00"),
    name: "Jane Doe",
    email: "jane@example.com",
    timeZone: "Europe/Berlin",
    answers: [],
    idempotencyKey: randomUUID(),
    ...patch,
  };
}

export function fakeDeps() {
  const calendar = createFakeCalendar();
  const clock = { now: NOW };
  const deps: SchedulingDeps = {
    resolveCalendar: () => Promise.resolve(ok(calendar)),
    now: () => clock.now,
  };
  return { calendar, clock, deps };
}

export async function rowsOfHost(db: Db, hostId: string) {
  const made = await db.select().from(activities).where(eq(activities.ownerId, hostId));
  const booked = await db
    .select()
    .from(schedulingBookings)
    .where(eq(schedulingBookings.hostId, hostId));
  return { activities: made.length, bookings: booked.length };
}

export async function startBoss(url: string) {
  const boss = new PgBoss({ connectionString: url, supervise: false, schedule: false });
  await boss.start();
  await boss.createQueue(PGBOSS_QUEUE_SCHEDULING_GOOGLE, { policy: "singleton" });
  setBoss(boss);
  return {
    boss,
    queued: (bookingId: string) =>
      boss.findJobs(PGBOSS_QUEUE_SCHEDULING_GOOGLE, { key: bookingId, queued: true }),
    stop: async () => {
      Reflect.deleteProperty(globalThis, Symbol.for("warpdrive.jobs.boss"));
      await boss.stop({ graceful: false });
    },
  };
}
