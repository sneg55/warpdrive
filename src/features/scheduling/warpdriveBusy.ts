import { and, eq, isNotNull, isNull, ne, notExists, or, sql } from "drizzle-orm";
import { activities, deals, organizations, persons, schedulingBookings } from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { hasActiveBooking } from "./deleteKeepingMeetings";
import type { Interval } from "./slots";

function isLive(
  db: DbOrTx,
  link: typeof activities.dealId | typeof activities.personId | typeof activities.orgId,
  table: typeof deals | typeof persons | typeof organizations,
) {
  const deleted = and(eq(table.id, link), isNotNull(table.deletedAt));
  return notExists(db.select({ id: table.id }).from(table).where(deleted));
}

function decidingParentIsLive(db: DbOrTx) {
  const { dealId, personId, orgId } = activities;
  const onDeal = isNotNull(dealId);
  return and(
    isLive(db, dealId, deals),
    or(onDeal, isLive(db, personId, persons)),
    or(onDeal, isNotNull(personId), isLive(db, orgId, organizations)),
  );
}

export async function warpdriveBusy(
  db: DbOrTx,
  a: { hostId: string; range: Interval; excludeActivityId: string | null },
  signal: AbortSignal,
): Promise<Interval[]> {
  signal.throwIfAborted();
  const minutes = sql`COALESCE(${activities.durationMinutes}, ${schedulingBookings.durationMinutes}, 0)`;
  const storedEnd = sql`CASE WHEN ${activities.endAt} > ${activities.dueAt} THEN ${activities.endAt} END`;
  const activityEnd = sql`COALESCE(${storedEnd}, ${activities.dueAt} + make_interval(mins => ${minutes}))`;
  const from = a.range.start.toISOString();
  const to = a.range.end.toISOString();
  const activeBooking = and(
    eq(schedulingBookings.activityId, activities.id),
    eq(schedulingBookings.hostId, a.hostId),
    eq(schedulingBookings.status, "booked"),
  );
  const rows = await db
    .select({ start: activities.dueAt, end: activityEnd.mapWith(activities.dueAt) })
    .from(activities)
    .leftJoin(schedulingBookings, activeBooking)
    .where(
      and(
        isNull(activities.deletedAt),
        eq(activities.done, false),
        eq(activities.allDay, false),
        isNotNull(activities.dueAt),
        or(eq(activities.assigneeId, a.hostId), isNotNull(schedulingBookings.id)),
        a.excludeActivityId === null ? undefined : ne(activities.id, a.excludeActivityId),
        sql`${activities.dueAt} < ${to}`,
        sql`(${activityEnd} > ${from} OR ${activities.dueAt} >= ${from})`,
        or(hasActiveBooking(db), decidingParentIsLive(db)),
      ),
    );
  signal.throwIfAborted();
  return rows.flatMap(({ start, end }) => (start === null ? [] : [{ start, end }]));
}
