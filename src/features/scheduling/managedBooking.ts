import { eq, getTableColumns } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type Activity, activities, schedulingBookings, schedulingLinks, users } from "@/db/schema";
import type { SchedulingBooking, SchedulingLink } from "@/db/schema/scheduling";
import { can } from "@/features/permissions/can";
import { type HydratedActor, hydrateActor } from "@/server/hydrateActor";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { isSchedulerOn } from "./companySwitch";

export interface ManagedRows {
  booking: SchedulingBooking;
  activity: Activity;
}

export interface ManagedBooking extends ManagedRows {
  link: SchedulingLink;
  host: HydratedActor | null;
  hostName: string;
  schedulerOn: boolean;
}

export async function loadManagedBooking(
  db: Db,
  manageToken: string,
  signal: AbortSignal,
): Promise<Result<ManagedBooking, AppError>> {
  signal.throwIfAborted();
  const [found] = await db
    .select({
      booking: getTableColumns(schedulingBookings),
      activity: getTableColumns(activities),
      link: getTableColumns(schedulingLinks),
      hostName: users.name,
    })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .innerJoin(schedulingLinks, eq(schedulingLinks.id, schedulingBookings.linkId))
    .innerJoin(users, eq(users.id, schedulingBookings.hostId))
    .where(eq(schedulingBookings.manageToken, manageToken));
  signal.throwIfAborted();
  if (found === undefined) {
    return err(new AppError(ERROR_IDS.SCHED_BOOKING_NOT_FOUND, "booking not found"));
  }
  const host = await hydrateActor(db, found.booking.hostId, signal);
  return ok({ ...found, host, schedulerOn: await isSchedulerOn(db, signal) });
}

export async function lockManagedRows(
  tx: DbOrTx,
  { booking, activity }: ManagedRows,
  signal: AbortSignal,
): Promise<ManagedRows> {
  signal.throwIfAborted();
  const [lockedActivity] = await tx
    .select()
    .from(activities)
    .where(eq(activities.id, activity.id))
    .for("update");
  const [lockedBooking] = await tx
    .select()
    .from(schedulingBookings)
    .where(eq(schedulingBookings.id, booking.id))
    .for("update");
  signal.throwIfAborted();
  if (lockedActivity === undefined || lockedBooking === undefined) {
    throw new AppError(ERROR_IDS.SCHED_BOOKING_NOT_FOUND, "booking rows vanished", {
      bookingId: booking.id,
    });
  }
  return { booking: lockedBooking, activity: lockedActivity };
}

export function bookingCancelled() {
  return err(new AppError(ERROR_IDS.SCHED_BOOKING_CANCELLED, "meeting is cancelled"));
}

export function startedRefusal({ activity }: ManagedRows, now: Date) {
  if (activity.dueAt === null || activity.dueAt > now) return null;
  return err(new AppError(ERROR_IDS.SCHED_BOOKING_STARTED, "meeting has already started"));
}

export function isCancelled({ booking, activity }: ManagedRows): boolean {
  return booking.status === "cancelled" || activity.deletedAt !== null;
}

export function rescheduleRefusal(rows: ManagedRows, now: Date) {
  return isCancelled(rows) ? bookingCancelled() : startedRefusal(rows, now);
}

export function acceptsReschedule({
  link,
  host,
  schedulerOn,
}: {
  link: Pick<SchedulingLink, "deletedAt">;
  host: HydratedActor | null;
  schedulerOn: boolean;
}): boolean {
  return schedulerOn && link.deletedAt === null && host !== null && can(host, "activity.create");
}
