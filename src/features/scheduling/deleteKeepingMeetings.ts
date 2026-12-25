import { and, asc, eq, exists, isNull } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import { activities, schedulingBookings } from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { Result } from "@/types/result";

const LINK_TO = {
  deal: { column: activities.dealId, cleared: { dealId: null } },
  person: { column: activities.personId, cleared: { personId: null } },
  organization: { column: activities.orgId, cleared: { orgId: null } },
} as const;

export function hasActiveBooking(db: DbOrTx) {
  return exists(
    db
      .select({ id: schedulingBookings.id })
      .from(schedulingBookings)
      .where(
        and(
          eq(schedulingBookings.activityId, activities.id),
          eq(schedulingBookings.status, "booked"),
        ),
      ),
  );
}

export async function deleteKeepingMeetings<T>(
  tx: DbOrTx,
  record: { kind: keyof typeof LINK_TO; id: string },
  deleteRecord: () => Promise<Result<T, AppError>>,
  signal: AbortSignal,
): Promise<Result<T, AppError>> {
  signal.throwIfAborted();
  const { column, cleared } = LINK_TO[record.kind];
  const itsMeetings = and(
    eq(column, record.id),
    isNull(activities.deletedAt),
    hasActiveBooking(tx),
  );
  await tx
    .select({ id: activities.id })
    .from(activities)
    .where(itsMeetings)
    .orderBy(asc(activities.id))
    .for("update");
  signal.throwIfAborted();
  const deleted = await deleteRecord();
  if (!deleted.ok) return deleted;
  await tx.update(activities).set(cleared).where(itsMeetings);
  signal.throwIfAborted();
  return deleted;
}
