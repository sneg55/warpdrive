import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Activity } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import type { Interval } from "./slots";

const MS_PER_MINUTE = 60_000;

export function meetingInterval(
  activity: Activity,
  booking: Pick<SchedulingBooking, "durationMinutes">,
): Interval {
  const { dueAt: start, endAt } = activity;
  if (start === null) {
    throw new AppError(ERROR_IDS.ACTIVITY_BOOKED_NEEDS_TIME, "booked meeting has no start", {
      id: activity.id,
    });
  }
  if (endAt !== null && endAt > start) return { start, end: endAt };
  const minutes = activity.durationMinutes ?? booking.durationMinutes;
  return { start, end: new Date(start.getTime() + minutes * MS_PER_MINUTE) };
}

export function meetingIsOver(
  activity: Activity,
  booking: Pick<SchedulingBooking, "durationMinutes">,
  now: Date,
): boolean {
  return meetingInterval(activity, booking).end <= now;
}

export function startsAfter(activity: Pick<Activity, "dueAt">, now: Date): boolean {
  return activity.dueAt !== null && activity.dueAt > now;
}

export function meetingMinutes(interval: Interval): number {
  return Math.ceil((interval.end.getTime() - interval.start.getTime()) / MS_PER_MINUTE);
}
