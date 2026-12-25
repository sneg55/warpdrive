import { and, eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { type Activity, schedulingBookings } from "@/db/schema";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { queueGoogleChange } from "./google/enqueue";

function activeBookingOf(activityId: string) {
  return and(
    eq(schedulingBookings.activityId, activityId),
    eq(schedulingBookings.status, "booked"),
  );
}

async function activeBookingId(
  tx: DbOrTx,
  activityId: string,
  signal: AbortSignal,
): Promise<string | undefined> {
  signal.throwIfAborted();
  const [booking] = await tx
    .select({ id: schedulingBookings.id })
    .from(schedulingBookings)
    .where(activeBookingOf(activityId));
  signal.throwIfAborted();
  return booking?.id;
}

export async function hostsBookedMeeting(
  tx: DbOrTx,
  actor: PermSetUser,
  activityId: string,
  signal: AbortSignal,
): Promise<boolean> {
  if (!actor.isActive) return false;
  signal.throwIfAborted();
  const hosted = eq(schedulingBookings.hostId, actor.id);
  const [booking] = await tx
    .select({ id: schedulingBookings.id })
    .from(schedulingBookings)
    .where(and(activeBookingOf(activityId), hosted));
  signal.throwIfAborted();
  return booking !== undefined;
}

function changesEvent(before: Activity, after: Activity): boolean {
  return (
    before.dueAt?.getTime() !== after.dueAt?.getTime() ||
    before.endAt?.getTime() !== after.endAt?.getTime() ||
    before.durationMinutes !== after.durationMinutes ||
    before.location !== after.location ||
    before.videoCallUrl !== after.videoCallUrl
  );
}

export async function assertBookedMeetingKeepsTime(
  tx: DbOrTx,
  current: Activity,
  next: { dueAt?: Date | null; allDay?: boolean },
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  if (next.dueAt !== null && next.allDay !== true) return ok(undefined);
  if ((await activeBookingId(tx, current.id, signal)) === undefined) return ok(undefined);
  return err(
    new AppError(ERROR_IDS.ACTIVITY_BOOKED_NEEDS_TIME, "a booked meeting needs a time", {
      id: current.id,
    }),
  );
}

export async function onActivityUpdated(
  tx: DbOrTx,
  before: Activity,
  after: Activity,
  signal: AbortSignal,
): Promise<void> {
  if (!changesEvent(before, after)) return;
  const bookingId = await activeBookingId(tx, after.id, signal);
  if (bookingId !== undefined) await queueGoogleChange(tx, bookingId, signal);
}

export async function onActivityDeleted(
  tx: DbOrTx,
  activityId: string,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const [booking] = await tx
    .update(schedulingBookings)
    .set({ status: "cancelled", cancelledBy: "owner" })
    .where(activeBookingOf(activityId))
    .returning({ id: schedulingBookings.id });
  signal.throwIfAborted();
  if (booking !== undefined) await queueGoogleChange(tx, booking.id, signal);
}
