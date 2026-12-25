import { and, eq, getTableColumns, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ERROR_IDS, type ErrorId, isErrorId } from "@/constants/errorIds";
import type { BookingAnswer } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { type Activity, activities, schedulingBookings, users } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import { resolveActivityVisibility } from "@/features/activities/visibility";
import { can } from "@/features/permissions/can";
import { canSee } from "@/features/permissions/canSee";
import type { PermSetUser } from "@/features/permissions/effective";
import type { VisibleActivity } from "@/features/permissions/types";
import { gaveUp } from "./google/unsent";
import { meetingIsOver, startsAfter } from "./meetingInterval";
import { bookingAnswersSchema, cleanVideoUrl } from "./schemas";
import { parseColumn } from "./slots";

export interface ActivityBooking {
  inviteeName: string;
  inviteeEmail: string;
  hostName: string;
  hostIsAssignee: boolean;
  invite: "sending" | "sent" | "not_sent";
  reason: ErrorId | null;
  revision: number;
  canResend: boolean;
  isOver: boolean;
}

export interface ActivityBookingWithAnswers extends ActivityBooking {
  answers: BookingAnswer[];
  videoUrl: string | null;
}

const INVITE_STATE = {
  pending: "sending",
  synced: "sent",
  failed: "not_sent",
} as const satisfies Record<SchedulingBooking["googleStatus"], ActivityBooking["invite"]>;

export const bookingHosts = alias(users, "booking_hosts");

export const activeBookingOfActivity = and(
  eq(schedulingBookings.activityId, activities.id),
  eq(schedulingBookings.status, "booked"),
);

export const bookingColumns = {
  hostId: schedulingBookings.hostId,
  inviteeName: schedulingBookings.inviteeName,
  inviteeEmail: schedulingBookings.inviteeEmail,
  durationMinutes: schedulingBookings.durationMinutes,
  googleStatus: schedulingBookings.googleStatus,
  googleErrorId: schedulingBookings.googleErrorId,
  googleRevision: schedulingBookings.googleRevision,
  updatedAt: schedulingBookings.updatedAt,
};

export type BookingRow = Pick<SchedulingBooking, keyof typeof bookingColumns>;

export function inviteOf(
  booking: Pick<BookingRow, "googleStatus" | "updatedAt">,
  now: Date,
): ActivityBooking["invite"] {
  return gaveUp(booking, now) ? "not_sent" : INVITE_STATE[booking.googleStatus];
}

function reasonShown(invite: ActivityBooking["invite"], errorId: string | null): ErrorId | null {
  const isTold =
    invite === "not_sent" || (invite === "sent" && errorId === ERROR_IDS.SCHED_MEET_REFUSED);
  return isTold && isErrorId(errorId) ? errorId : null;
}

export function toActivityBooking(
  { booking, hostName, activity }: { booking: BookingRow; hostName: string; activity: Activity },
  { actor, visibility }: { actor: PermSetUser; visibility: VisibleActivity },
  now: Date,
): ActivityBooking {
  const invite = inviteOf(booking, now);
  return {
    inviteeName: booking.inviteeName,
    inviteeEmail: booking.inviteeEmail,
    hostName,
    hostIsAssignee: booking.hostId === activity.assigneeId,
    invite,
    reason: reasonShown(invite, booking.googleErrorId),
    revision: booking.googleRevision,
    canResend: startsAfter(activity, now) && can(actor, "activity.edit", visibility),
    isOver: activity.dueAt !== null && meetingIsOver(activity, booking, now),
  };
}

export async function bookingForActivity(
  db: Db,
  actor: PermSetUser,
  activityId: string,
  signal: AbortSignal,
): Promise<ActivityBookingWithAnswers | null> {
  signal.throwIfAborted();
  const [found] = await db
    .select({
      activity: getTableColumns(activities),
      booking: bookingColumns,
      bookingId: schedulingBookings.id,
      answers: schedulingBookings.answers,
      hostName: bookingHosts.name,
    })
    .from(activities)
    .innerJoin(schedulingBookings, activeBookingOfActivity)
    .innerJoin(bookingHosts, eq(bookingHosts.id, schedulingBookings.hostId))
    .where(and(eq(activities.id, activityId), isNull(activities.deletedAt)));
  signal.throwIfAborted();
  if (found === undefined) return null;
  const visibility = await resolveActivityVisibility(db, found.activity, signal);
  if (visibility === null || !canSee(actor, visibility)) return null;
  return {
    ...toActivityBooking(found, { actor, visibility }, new Date()),
    answers: parseColumn(bookingAnswersSchema, found.answers, found.bookingId),
    videoUrl: cleanVideoUrl(found.activity.videoCallUrl),
  };
}
