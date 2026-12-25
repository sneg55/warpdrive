import { type AppError, ERROR_IDS } from "@/constants/errorIds";
import { GOOGLE_RECORD_TIMEOUT_MS } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import { meetingIsOver } from "../meetingInterval";
import { notifyHost } from "../notifyHost";
import type { SchedulingDeps } from "../offered";
import { awaitConference } from "./awaitConference";
import type { CalendarClient, CalendarEvent } from "./client";
import { calendarUnavailable, neverExisted } from "./failures";
import { recordFailure } from "./recordFailure";
import {
  isCalledOff,
  loadSyncRows,
  markMeetRefused,
  markSynced,
  type Revision,
  recordMeetUrl,
  type SyncRows,
} from "./syncRecords";
import { patchKeepingMeet, upsertEvent, wantsMeet } from "./upsertEvent";

export interface SyncJob extends Revision {
  finalAttempt: boolean;
}

type Outcome = Promise<Result<void, AppError>>;

async function synced(db: Db, job: SyncJob, signal: AbortSignal): Outcome {
  await markSynced(db, job, signal);
  return ok(undefined);
}

async function removeEvent(
  db: Db,
  client: CalendarClient,
  { booking }: SyncRows,
  job: SyncJob,
  signal: AbortSignal,
): Outcome {
  const removed = await client.remove(booking.googleEventId, signal);
  if (!removed.ok && removed.error.id !== ERROR_IDS.SCHED_EVENT_GONE) return removed;
  return synced(db, job, signal);
}

async function meetRefused(
  db: Db,
  { booking, activity }: SyncRows,
  job: SyncJob,
  signal: AbortSignal,
): Outcome {
  if (await markMeetRefused(db, { ...job, activityId: activity.id }, signal)) {
    await notifyHost(db, { event: "meet_refused", booking, activity, signal });
  }
  return ok(undefined);
}

async function settleMeet(
  db: Db,
  rows: SyncRows,
  event: CalendarEvent,
  job: SyncJob,
  signal: AbortSignal,
): Outcome {
  if (event.conference === "ready" && event.hangoutLink !== null) {
    const at = { ...job, activityId: rows.activity.id };
    await recordMeetUrl(db, at, event.hangoutLink, signal);
    return ok(undefined);
  }
  if (event.conference === "pending" && !job.finalAttempt) {
    return err(calendarUnavailable({ bookingId: job.bookingId }));
  }
  return meetRefused(db, rows, job, AbortSignal.timeout(GOOGLE_RECORD_TIMEOUT_MS));
}

async function settleEnded(
  db: Db,
  client: CalendarClient,
  rows: SyncRows,
  job: SyncJob & { now: Date },
  signal: AbortSignal,
): Outcome {
  const calledOff = isCalledOff(rows);
  const found = await client.get(rows.booking.googleEventId, signal);
  if (!found.ok) {
    if (found.error.id !== ERROR_IDS.SCHED_EVENT_GONE) return found;
    if (calledOff || !neverExisted(found.error)) return synced(db, job, signal);
    const recording = AbortSignal.timeout(GOOGLE_RECORD_TIMEOUT_MS);
    const failure = { errorId: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, neverSent: true };
    await recordFailure(db, job, { ...failure, now: job.now }, recording);
    return ok(undefined);
  }
  const { end } = found.value;
  if (end !== null && end <= job.now) return synced(db, job, signal);
  if (calledOff) return removeEvent(db, client, rows, job, signal);
  const patched = await patchKeepingMeet(client, rows, found.value, signal);
  return patched.ok ? synced(db, job, signal) : patched;
}

export async function reconcileBooking(
  db: Db,
  deps: SchedulingDeps,
  job: SyncJob,
  signal: AbortSignal,
): Outcome {
  const rows = await loadSyncRows(db, job.bookingId, signal);
  if (rows === null || rows.booking.googleRevision > job.revision) return ok(undefined);
  const { booking, activity } = rows;
  const client = await deps.resolveCalendar(booking.hostId, signal);
  if (!client.ok) return client;
  const now = deps.now();
  if (meetingIsOver(activity, booking, now)) {
    return settleEnded(db, client.value, rows, { ...job, now }, signal);
  }
  if (isCalledOff(rows)) return removeEvent(db, client.value, rows, job, signal);
  const written = await upsertEvent(db, client.value, rows, signal);
  if (!written.ok) return written;
  if (!wantsMeet(rows)) return synced(db, job, signal);
  const how = { wait: deps.wait, finalAttempt: job.finalAttempt };
  const event = await awaitConference(client.value, written.value, how, signal);
  return settleMeet(db, rows, event, job, signal);
}
