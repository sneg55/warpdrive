import { type AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import type { CalendarClient, CalendarEvent, EventBody } from "./client";
import { eventBody } from "./eventBody";
import { calendarUnavailable } from "./failures";
import { replaceEventId, type SyncRows } from "./syncRecords";

type Written = Promise<Result<CalendarEvent, AppError>>;

export function wantsMeet({ booking, activity }: SyncRows): boolean {
  if (booking.videoMode !== "google_meet") return false;
  return activity.videoCallUrl === null || activity.videoCallUrl === booking.googleMeetUrl;
}

function bodyFor(rows: SyncRows, id: string, existing: CalendarEvent | null): EventBody {
  const has = existing?.conference === "ready" || existing?.conference === "pending";
  return eventBody({
    ...rows,
    ownMeetLink: existing?.hangoutLink ?? null,
    meetRequestId: wantsMeet(rows) && !has ? id : null,
  });
}

function alreadyHolds(event: CalendarEvent, body: EventBody): boolean {
  return (
    body.meetRequestId === null &&
    event.summary === body.summary &&
    event.description === body.description &&
    event.location === (body.location ?? "") &&
    event.start?.getTime() === body.start.getTime() &&
    event.end?.getTime() === body.end.getTime()
  );
}

async function droppingDeniedMeet(body: EventBody, write: (body: EventBody) => Written): Written {
  const first = await write(body);
  if (first.ok || body.meetRequestId === null) return first;
  if (first.error.id !== ERROR_IDS.SCHED_CALENDAR_DENIED) return first;
  return write({ ...body, meetRequestId: null });
}

async function patchTo(
  body: EventBody,
  client: CalendarClient,
  { booking }: SyncRows,
  existing: CalendarEvent,
  signal: AbortSignal,
): Written {
  if (alreadyHolds(existing, body)) return ok(existing);
  const id = booking.googleEventId;
  const patched = await droppingDeniedMeet(body, (sent) => client.patch(id, sent, signal));
  if (patched.ok || patched.error.id !== ERROR_IDS.SCHED_EVENT_GONE) return patched;
  return err(calendarUnavailable({ bookingId: booking.id }));
}

export function patchKeepingMeet(
  client: CalendarClient,
  rows: SyncRows,
  existing: CalendarEvent,
  signal: AbortSignal,
): Written {
  const body = bodyFor(rows, rows.booking.googleEventId, existing);
  return patchTo({ ...body, meetRequestId: null }, client, rows, existing, signal);
}

export async function upsertEvent(
  db: Db,
  client: CalendarClient,
  rows: SyncRows,
  signal: AbortSignal,
): Written {
  let eventId = rows.booking.googleEventId;
  const patch = (existing: CalendarEvent) =>
    patchTo(bodyFor(rows, eventId, existing), client, rows, existing, signal);
  const insert = () =>
    droppingDeniedMeet(bodyFor(rows, eventId, null), (sent) =>
      client.insert(eventId, sent, signal),
    );

  const found = await client.get(eventId, signal);
  if (found.ok) return patch(found.value);
  if (found.error.id !== ERROR_IDS.SCHED_EVENT_GONE) return found;
  const inserted = await insert();
  if (inserted.ok || inserted.error.id !== ERROR_IDS.SCHED_EVENT_EXISTS) return inserted;
  const again = await client.get(eventId, signal);
  if (again.ok) return patch(again.value);
  if (again.error.id !== ERROR_IDS.SCHED_EVENT_GONE) return again;
  eventId = await replaceEventId(db, rows.booking.id, signal);
  return insert();
}
