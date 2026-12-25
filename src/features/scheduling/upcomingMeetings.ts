import { and, getTableColumns, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { activities, schedulingBookings } from "@/db/schema";
import { resolveActivityVisibility } from "@/features/activities/visibility";
import { canSee } from "@/features/permissions/canSee";
import type { PermSetUser } from "@/features/permissions/effective";
import {
  type ActivityBooking,
  activeBookingOfActivity,
  bookingColumns,
  inviteOf,
} from "./bookingForActivity";
import { meetingIsOver } from "./meetingInterval";

export type UpcomingMeeting = Pick<ActivityBooking, "inviteeName" | "invite">;

export async function upcomingMeetingsAmong(
  db: Db,
  actor: PermSetUser,
  activityIds: string[],
  signal: AbortSignal,
): Promise<UpcomingMeeting[]> {
  signal.throwIfAborted();
  const booked = await db
    .select({ activity: getTableColumns(activities), booking: bookingColumns })
    .from(activities)
    .innerJoin(schedulingBookings, activeBookingOfActivity)
    .where(and(inArray(activities.id, activityIds), isNull(activities.deletedAt)));
  signal.throwIfAborted();
  const now = new Date();
  const upcoming: UpcomingMeeting[] = [];
  for (const { activity, booking } of booked) {
    if (activity.dueAt !== null && meetingIsOver(activity, booking, now)) continue;
    const visibility = await resolveActivityVisibility(db, activity, signal);
    if (visibility === null || !canSee(actor, visibility)) continue;
    upcoming.push({ inviteeName: booking.inviteeName, invite: inviteOf(booking, now) });
  }
  return upcoming;
}
