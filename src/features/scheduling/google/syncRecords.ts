import { randomUUID } from "node:crypto";
import { and, eq, getTableColumns, isNull, ne, or } from "drizzle-orm";
import { ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type Activity, activities, schedulingBookings, users } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";

export interface SyncRows {
  booking: SchedulingBooking;
  activity: Activity;
  hostName: string;
}

export function isCalledOff({ booking, activity }: Pick<SyncRows, "booking" | "activity">) {
  return booking.status === "cancelled" || activity.deletedAt !== null;
}

export interface Revision {
  bookingId: string;
  revision: number;
}

function stillAt({ bookingId, revision }: Revision) {
  return and(eq(schedulingBookings.id, bookingId), eq(schedulingBookings.googleRevision, revision));
}

export async function loadSyncRows(
  db: Db,
  bookingId: string,
  signal: AbortSignal,
): Promise<SyncRows | null> {
  signal.throwIfAborted();
  const [found] = await db
    .select({
      booking: getTableColumns(schedulingBookings),
      activity: getTableColumns(activities),
      hostName: users.name,
    })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .innerJoin(users, eq(users.id, schedulingBookings.hostId))
    .where(eq(schedulingBookings.id, bookingId));
  signal.throwIfAborted();
  return found ?? null;
}

export async function markSynced(db: Db, at: Revision, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  await db
    .update(schedulingBookings)
    .set({ googleStatus: "synced", googleErrorId: null })
    .where(stillAt(at));
  signal.throwIfAborted();
}

export async function markMeetRefused(db: Db, at: Revision, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  const refused = ERROR_IDS.SCHED_MEET_REFUSED;
  const unrecorded = or(
    isNull(schedulingBookings.googleErrorId),
    ne(schedulingBookings.googleErrorId, refused),
  );
  const newly = await db
    .update(schedulingBookings)
    .set({ googleStatus: "synced", googleErrorId: refused })
    .where(and(stillAt(at), unrecorded))
    .returning({ id: schedulingBookings.id });
  signal.throwIfAborted();
  return newly.length > 0;
}

export async function markFailed(
  db: Db,
  at: Revision,
  errorId: ErrorId,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const newly = await db
    .update(schedulingBookings)
    .set({ googleStatus: "failed", googleErrorId: errorId })
    .where(and(stillAt(at), eq(schedulingBookings.googleStatus, "pending")))
    .returning({ id: schedulingBookings.id });
  signal.throwIfAborted();
  return newly.length > 0;
}

export async function replaceEventId(
  db: Db,
  bookingId: string,
  signal: AbortSignal,
): Promise<string> {
  signal.throwIfAborted();
  const googleEventId = randomUUID().replaceAll("-", "");
  await db
    .update(schedulingBookings)
    .set({ googleEventId })
    .where(eq(schedulingBookings.id, bookingId));
  signal.throwIfAborted();
  return googleEventId;
}

export async function recordMeetUrl(
  db: Db,
  at: Revision & { activityId: string },
  url: string,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  await db.transaction(async (tx) => {
    const activity = eq(activities.id, at.activityId);
    await tx.select({ id: activities.id }).from(activities).where(activity).for("update");
    const [booking] = await tx.select().from(schedulingBookings).where(stillAt(at)).for("update");
    if (booking === undefined) return;
    const previous = booking.googleMeetUrl;
    const replaceable = or(
      isNull(activities.videoCallUrl),
      previous === null ? undefined : eq(activities.videoCallUrl, previous),
    );
    const written = await tx
      .update(activities)
      .set({ videoCallUrl: url })
      .where(and(activity, replaceable))
      .returning({ id: activities.id });
    await tx
      .update(schedulingBookings)
      .set({
        googleStatus: "synced",
        googleErrorId: null,
        googleMeetUrl: written.length > 0 ? url : previous,
      })
      .where(stillAt(at));
  });
  signal.throwIfAborted();
}
