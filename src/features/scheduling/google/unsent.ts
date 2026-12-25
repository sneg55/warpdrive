import { and, eq, gt, inArray, lt, or } from "drizzle-orm";
import { GOOGLE_STUCK_AFTER_SECONDS } from "@/constants/scheduling";
import { activities, schedulingBookings } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";

const stuckSince = (now: Date) => new Date(now.getTime() - GOOGLE_STUCK_AFTER_SECONDS * 1000);

export function gaveUp(
  { googleStatus, updatedAt }: Pick<SchedulingBooking, "googleStatus" | "updatedAt">,
  now: Date,
): boolean {
  return googleStatus === "failed" || (googleStatus === "pending" && updatedAt < stuckSince(now));
}

const upcomingOf = (hostId: string, now: Date) =>
  and(eq(schedulingBookings.hostId, hostId), gt(activities.dueAt, now));

export function unfinishedBy(hostId: string, now: Date) {
  const unfinished = inArray(schedulingBookings.googleStatus, ["pending", "failed"]);
  return and(upcomingOf(hostId, now), unfinished);
}

export function unsentBy(hostId: string, now: Date) {
  const { googleStatus, updatedAt } = schedulingBookings;
  const stuck = and(eq(googleStatus, "pending"), lt(updatedAt, stuckSince(now)));
  return and(upcomingOf(hostId, now), or(eq(googleStatus, "failed"), stuck));
}
