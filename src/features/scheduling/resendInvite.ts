import { and, eq, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type Activity, activities, schedulingBookings } from "@/db/schema";
import { resolveActivityVisibility } from "@/features/activities/visibility";
import { can } from "@/features/permissions/can";
import { canSee } from "@/features/permissions/canSee";
import { permDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { readCalendarConnection } from "./google/connect";
import { queueGoogleChange } from "./google/enqueue";
import { gaveUp } from "./google/unsent";
import { startsAfter } from "./meetingInterval";

async function lockEditableActivity(
  tx: DbOrTx,
  actor: PermSetUser,
  id: string,
  signal: AbortSignal,
): Promise<Result<Activity, AppError>> {
  signal.throwIfAborted();
  const [activity] = await tx
    .select()
    .from(activities)
    .where(and(eq(activities.id, id), isNull(activities.deletedAt)))
    .for("update");
  const visibility =
    activity === undefined ? null : await resolveActivityVisibility(tx, activity, signal);
  if (activity === undefined || visibility === null || !canSee(actor, visibility)) {
    return err(new AppError(ERROR_IDS.ACTIVITY_NOT_FOUND, "activity not found", { id }));
  }
  if (!can(actor, "activity.edit", visibility)) {
    return err(permDenied(actor, "activity.edit", visibility, { id }));
  }
  return ok(activity);
}

export async function resendInvite(
  db: Db,
  actor: PermSetUser,
  activityId: string,
  signal: AbortSignal,
): Promise<Result<{ queued: boolean }, AppError>> {
  return db.transaction(async (tx) => {
    const activity = await lockEditableActivity(tx, actor, activityId, signal);
    if (!activity.ok) return activity;
    const [booking] = await tx
      .select()
      .from(schedulingBookings)
      .where(
        and(eq(schedulingBookings.activityId, activityId), eq(schedulingBookings.status, "booked")),
      )
      .for("update");
    if (booking === undefined) {
      return err(
        new AppError(ERROR_IDS.SCHED_BOOKING_NOT_FOUND, "no active booking", { activityId }),
      );
    }
    const now = new Date();
    if (!gaveUp(booking, now)) return ok({ queued: false });
    if (!startsAfter(activity.value, now)) {
      return err(
        new AppError(ERROR_IDS.SCHED_BOOKING_STARTED, "meeting already started", { activityId }),
      );
    }
    const connection = await readCalendarConnection(tx, booking.hostId, signal);
    if (connection.state !== "ready") {
      return err(new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "calendar is not connected"));
    }
    await queueGoogleChange(tx, booking.id, signal);
    return ok({ queued: true });
  });
}
