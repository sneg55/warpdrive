import type { AppError } from "@/constants/errorIds";
import { readJson } from "@/features/email/provider/agenticHttp";
import { err, ok, type Result } from "@/types/result";
import type { Interval } from "../slots";
import {
  type CalendarOperation,
  calendarUnavailable,
  eventGone,
  failureFromResponse,
} from "./failures";
import { type EventResponse, eventResponseSchema, freeBusyResponseSchema } from "./schemas";

export interface CalendarEvent {
  id: string;
  status: string;
  hangoutLink: string | null;
  conference: "none" | "pending" | "ready" | "failed";
  summary: string;
  description: string;
  location: string;
  start: Date | null;
  end: Date | null;
}

export interface EventBody {
  summary: string;
  description: string;
  location: string | null;
  start: Date;
  end: Date;
  attendeeEmail: string;
  attendeeName: string;
  meetRequestId: string | null;
}

export interface CalendarClient {
  freeBusy(range: Interval, signal: AbortSignal): Promise<Result<Interval[], AppError>>;
  get(id: string, signal: AbortSignal): Promise<Result<CalendarEvent, AppError>>;
  insert(
    id: string,
    body: EventBody,
    signal: AbortSignal,
  ): Promise<Result<CalendarEvent, AppError>>;
  patch(id: string, body: EventBody, signal: AbortSignal): Promise<Result<CalendarEvent, AppError>>;
  remove(id: string, signal: AbortSignal): Promise<Result<void, AppError>>;
}

export type ResolveCalendar = (
  hostId: string,
  signal: AbortSignal,
) => Promise<Result<CalendarClient, AppError>>;

const API = "https://www.googleapis.com/calendar/v3";
const CALENDAR_ID = "primary";
const EVENTS = `${API}/calendars/${CALENDAR_ID}/events`;
const WRITE_QUERY = "?sendUpdates=all&conferenceDataVersion=1";
const FURTHEST_BEHIND_UTC_MS = 12 * 60 * 60 * 1000;

function eventPayload(body: EventBody) {
  const payload = {
    summary: body.summary,
    description: body.description,
    location: body.location ?? "",
    start: { dateTime: body.start.toISOString() },
    end: { dateTime: body.end.toISOString() },
  };
  if (body.meetRequestId === null) return payload;
  const createRequest = {
    requestId: body.meetRequestId,
    conferenceSolutionKey: { type: "hangoutsMeet" },
  };
  return { ...payload, conferenceData: { createRequest } };
}

function conferenceOf(event: EventResponse): CalendarEvent["conference"] {
  if (event.hangoutLink !== undefined) return "ready";
  const code = event.conferenceData?.createRequest?.status?.statusCode;
  if (code === "pending") return "pending";
  return code === "failure" ? "failed" : "none";
}

function lastMidnightAnywhere(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) + FURTHEST_BEHIND_UTC_MS);
}

function endOf({ end }: EventResponse): Date | null {
  if (end?.dateTime !== undefined) return end.dateTime;
  return end?.date === undefined ? null : lastMidnightAnywhere(end.date);
}

function toEvent(data: unknown): Result<CalendarEvent, AppError> {
  const parsed = eventResponseSchema.safeParse(data);
  if (!parsed.success) return err(calendarUnavailable());
  const { id, status, hangoutLink } = parsed.data;
  if (status === "cancelled") return err(eventGone());
  const conference = conferenceOf(parsed.data);
  const { summary = "", description = "", location = "", start } = parsed.data;
  return ok({
    id,
    status,
    hangoutLink: hangoutLink ?? null,
    conference,
    summary,
    description,
    location,
    start: start?.dateTime ?? null,
    end: endOf(parsed.data),
  });
}

function toBusy(data: unknown): Result<Interval[], AppError> {
  const parsed = freeBusyResponseSchema.safeParse(data);
  if (!parsed.success) return err(calendarUnavailable());
  const asked = parsed.data.calendars[CALENDAR_ID];
  const failed = asked?.errors ?? [];
  if (asked?.busy === undefined || failed.length > 0) {
    return err(calendarUnavailable({ reason: failed[0]?.reason ?? null }));
  }
  return ok(asked.busy);
}

export function createGoogleCalendarClient(accessToken: string): CalendarClient {
  async function call(
    operation: CalendarOperation,
    url: string,
    signal: AbortSignal,
    request: { method: string; payload?: unknown },
  ): Promise<Result<unknown, AppError>> {
    const headers = { Authorization: `Bearer ${accessToken}`, "content-type": "application/json" };
    const body = request.payload === undefined ? undefined : JSON.stringify(request.payload);
    let res: Response;
    try {
      res = await fetch(url, { method: request.method, headers, body, signal });
    } catch {
      signal.throwIfAborted();
      return err(calendarUnavailable());
    }
    signal.throwIfAborted();
    const answer = res.ok
      ? ok(await readJson(res))
      : err(await failureFromResponse(operation, res));
    signal.throwIfAborted();
    return answer;
  }

  const eventUrl = (id: string) => `${EVENTS}/${encodeURIComponent(id)}`;

  return {
    async freeBusy(range, signal) {
      const payload = {
        timeMin: range.start.toISOString(),
        timeMax: range.end.toISOString(),
        items: [{ id: CALENDAR_ID }],
      };
      const r = await call("freeBusy", `${API}/freeBusy`, signal, { method: "POST", payload });
      return r.ok ? toBusy(r.value) : r;
    },
    async get(id, signal) {
      const r = await call("get", eventUrl(id), signal, { method: "GET" });
      return r.ok ? toEvent(r.value) : r;
    },
    async insert(id, body, signal) {
      const attendees = [{ email: body.attendeeEmail, displayName: body.attendeeName }];
      const payload = { id, ...eventPayload(body), attendees };
      const request = { method: "POST", payload };
      const r = await call("insert", `${EVENTS}${WRITE_QUERY}`, signal, request);
      return r.ok ? toEvent(r.value) : r;
    },
    async patch(id, body, signal) {
      const request = { method: "PATCH", payload: eventPayload(body) };
      const r = await call("patch", `${eventUrl(id)}${WRITE_QUERY}`, signal, request);
      return r.ok ? toEvent(r.value) : r;
    },
    async remove(id, signal) {
      const url = `${eventUrl(id)}?sendUpdates=all`;
      const r = await call("remove", url, signal, { method: "DELETE" });
      return r.ok ? ok(undefined) : r;
    },
  };
}
