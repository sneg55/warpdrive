import { eq } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type Activity, activities, schedulingBookings } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import { recomputeDealActivityDates } from "@/features/activities/nextActivity";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { ok, type Result } from "@/types/result";
import { queueGoogleChange } from "./google/enqueue";
import {
  loadManagedBooking,
  lockManagedRows,
  type ManagedRows,
  startedRefusal,
} from "./managedBooking";
import { lockHost, type SchedulingDeps } from "./offered";

export { rescheduleBooking } from "./reschedule";
export { loadManagedBooking };

export interface Cancelled extends ManagedRows {
  changed: boolean;
}

async function cancelInTransaction(
  tx: DbOrTx,
  seen: ManagedRows,
  now: () => Date,
  signal: AbortSignal,
): Promise<Result<Cancelled, AppError>> {
  await lockHost(tx, seen.booking.hostId);
  signal.throwIfAborted();
  const rows = await lockManagedRows(tx, seen, signal);
  if (rows.booking.status === "cancelled") return ok({ ...rows, changed: false });
  const started = startedRefusal(rows, now());
  if (started !== null) return started;
  if (rows.activity.deletedAt === null) {
    await tx
      .update(activities)
      .set({ deletedAt: new Date() })
      .where(eq(activities.id, rows.activity.id));
  }
  await tx
    .update(schedulingBookings)
    .set({ status: "cancelled", cancelledBy: "invitee" })
    .where(eq(schedulingBookings.id, rows.booking.id));
  signal.throwIfAborted();
  if (rows.activity.dealId !== null) {
    await recomputeDealActivityDates(tx, rows.activity.dealId, signal);
  }
  await queueGoogleChange(tx, rows.booking.id, signal);
  return ok({ ...(await lockManagedRows(tx, rows, signal)), changed: true });
}

export async function cancelBooking(
  db: Db,
  deps: Pick<SchedulingDeps, "now">,
  manageToken: string,
  signal: AbortSignal,
): Promise<Result<{ activity: Activity; booking: SchedulingBooking; changed: boolean }, AppError>> {
  const found = await loadManagedBooking(db, manageToken, signal);
  if (!found.ok) return found;
  const { booking, activity } = found.value;
  if (booking.status === "cancelled") return ok({ booking, activity, changed: false });
  const started = startedRefusal(found.value, deps.now());
  if (started !== null) return started;
  return db.transaction((tx) => cancelInTransaction(tx, { booking, activity }, deps.now, signal));
}
