import { and, eq, sql } from "drizzle-orm";
import type { ErrorId } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { notifications } from "@/db/schema";
import type { MeetingEvent } from "@/features/notifications/meeting";
import { meetingIsOver } from "../meetingInterval";
import { notifyHost } from "../notifyHost";
import { isCalledOff, loadSyncRows, markFailed, type Revision, type SyncRows } from "./syncRecords";

const NOT_CHECKED = "not_checked" satisfies MeetingEvent;

export interface Failure {
  errorId: ErrorId;
  neverSent?: boolean;
}

function newsOf(rows: SyncRows, { neverSent = false }: Failure, now: Date): MeetingEvent {
  const { activity, booking } = rows;
  const isOver = activity.dueAt !== null && meetingIsOver(activity, booking, now);
  if (isOver && !neverSent) return NOT_CHECKED;
  return isCalledOff(rows) ? "removal_failed" : "invite_failed";
}

async function alreadyAskedToLook(
  db: Db,
  { booking }: SyncRows,
  signal: AbortSignal,
): Promise<boolean> {
  const { payload, userId } = notifications;
  const [asked] = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(
      and(
        eq(userId, booking.hostId),
        sql`${payload}->>'event' = ${NOT_CHECKED}`,
        sql`${payload}->>'bookingId' = ${booking.id}`,
      ),
    )
    .limit(1);
  signal.throwIfAborted();
  return asked !== undefined;
}

export async function recordFailure(
  db: Db,
  job: Revision,
  failure: Failure & { now: Date },
  signal: AbortSignal,
): Promise<void> {
  const { bookingId } = job;
  const { errorId, now } = failure;
  console.error(`${errorId} google sync failed`, { bookingId });
  if (!(await markFailed(db, job, errorId, signal))) return;
  const rows = await loadSyncRows(db, bookingId, signal);
  if (rows === null) return;
  const event = newsOf(rows, failure, now);
  if (event === NOT_CHECKED && (await alreadyAskedToLook(db, rows, signal))) return;
  await notifyHost(db, { event, booking: rows.booking, activity: rows.activity, signal });
}
