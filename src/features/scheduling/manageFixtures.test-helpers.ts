import { and, eq, sql } from "drizzle-orm";
import { PGBOSS_QUEUE_SCHEDULING_GOOGLE } from "@/constants/jobNames";
import type { Db } from "@/db/client";
import { activities, deals, schedulingBookings } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { book } from "./book";
import {
  bookingRequest,
  fakeDeps,
  seedHost,
  seedLink,
  seedShare,
} from "./bookingFixtures.test-helpers";
import { signal } from "./linkFixtures.test-helpers";

export async function bookedMeeting(
  db: Db,
  activityTypeId: string,
  patch: Partial<Parameters<typeof seedLink>[1]> = {},
  target: { dealId?: string } = {},
) {
  const host = await seedHost(db);
  const made = await seedLink(db, { ownerId: host.id, activityTypeId, ...patch });
  const share = await seedShare(db, made.link.id, target);
  const fake = fakeDeps();
  const r = await book(db, fake.deps, share.token, bookingRequest(), signal);
  if (!r.ok) throw r.error;
  const { booking, activity } = r.value;
  return { host, ...made, share, ...fake, booking, activity, manageToken: booking.manageToken };
}

export async function seedDeal(db: Db) {
  const { pipeline, stages } = await seedPipelineWithStages(db, ["Lead"]);
  const [deal] = await db
    .insert(deals)
    .values({
      title: "Deal",
      pipelineId: pipeline.id,
      stageId: stages[0]?.id ?? "",
      ownerId: (await seedUser(db)).id,
      visibilityLevel: "all",
    })
    .returning();
  return deal?.id ?? "";
}

export async function nextActivityAt(db: Db, dealId: string) {
  const [row] = await db.select().from(deals).where(eq(deals.id, dealId));
  return row?.nextActivityAt?.toISOString() ?? null;
}

export async function rows(db: Db, bookingId: string) {
  const [found] = await db
    .select()
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .where(and(eq(schedulingBookings.id, bookingId)));
  if (found === undefined) return Promise.reject(new Error("booking is missing"));
  return { booking: found.scheduling_bookings, activity: found.activities };
}

export async function jobCount(db: Db, bookingId: string): Promise<number> {
  const result = await db.execute(sql`
    SELECT count(*)::int AS jobs FROM pgboss.job
    WHERE name = ${PGBOSS_QUEUE_SCHEDULING_GOOGLE} AND data->>'bookingId' = ${bookingId}`);
  return Number(result.rows[0]?.jobs);
}

export async function markSynced(db: Db, bookingId: string) {
  await db
    .update(schedulingBookings)
    .set({ googleStatus: "synced", googleErrorId: "E_OLD" })
    .where(eq(schedulingBookings.id, bookingId));
}
