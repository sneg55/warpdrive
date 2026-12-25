import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { Result } from "@/types/result";
import { slotRequestFor } from "./bookingTransaction";
import { acceptsReschedule, loadManagedBooking, rescheduleRefusal } from "./managedBooking";
import { meetingInterval, meetingMinutes } from "./meetingInterval";
import { offeredSlots, type SchedulingDeps } from "./offered";
import { linkUnavailable } from "./publicLink";
import type { Interval } from "./slots";

export async function managedSlots(
  db: Db,
  deps: SchedulingDeps,
  a: { manageToken: string; range: Interval },
  signal: AbortSignal,
): Promise<Result<Date[], AppError>> {
  const found = await loadManagedBooking(db, a.manageToken, signal);
  if (!found.ok) return found;
  const { booking, activity, link } = found.value;
  const refused = rescheduleRefusal(found.value, deps.now());
  if (refused !== null) return refused;
  if (!acceptsReschedule(found.value)) return linkUnavailable();
  const interval = meetingInterval(activity, booking);
  const request = {
    ...slotRequestFor(link, booking.hostId, a.range.start),
    range: a.range,
    durationMinutes: meetingMinutes(interval),
    own: { activityId: activity.id, interval },
    fresh: false,
  };
  return offeredSlots(db, deps, request, signal);
}
