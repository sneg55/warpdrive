import { z } from "zod";
import { err, ok, type Result } from "@/types/result";
import type { PublicBookingView } from "../../publicView";

const WRITE_TIMEOUT_MS = 30_000;
const SERVER_ERROR_STATUS = 500;

export interface PublicFailure {
  id: string | null;
}

export type PublicAnswer<T> = Result<T, PublicFailure>;

export interface BookingDetails {
  start: string;
  name: string;
  email: string;
  timeZone: string;
  answers: { fieldId: string; value: string }[];
  idempotencyKey: string;
  code?: string;
}

const refusalSchema = z.object({ error: z.object({ id: z.string() }) });
const slotsSchema = z.object({ slots: z.array(z.iso.datetime()) });
const doneSchema = z.object({ ok: z.literal(true) });
const bookingSchema = z.object({
  booking: z.object({
    meetingName: z.string(),
    hostName: z.string(),
    hostIsTold: z.boolean(),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    inviteeEmail: z.string(),
    managePath: z.string(),
    canReschedule: z.boolean(),
    canCancel: z.boolean(),
    cancelled: z.boolean(),
  }),
});

export const bookingApiPath = (token: string): string => `/api/booking/${token}`;
export const manageApiPath = (token: string): string => `/api/booking/manage/${token}`;

const unanswered: PublicFailure = { id: null };

async function readRefusal(response: Response): Promise<PublicFailure> {
  if (response.status >= SERVER_ERROR_STATUS) return unanswered;
  const refusal = refusalSchema.safeParse(await response.json());
  return refusal.success ? { id: refusal.data.error.id } : unanswered;
}

export const writeSignal = (): AbortSignal => AbortSignal.timeout(WRITE_TIMEOUT_MS);

function hasTimedOut({ aborted, reason }: AbortSignal): boolean {
  return aborted && reason instanceof DOMException && reason.name === "TimeoutError";
}

async function ask<T>(
  request: { path: string; init?: RequestInit; schema: z.ZodType<T> },
  signal: AbortSignal,
): Promise<PublicAnswer<T>> {
  try {
    const response = await fetch(request.path, { ...request.init, signal });
    if (!response.ok) return err(await readRefusal(response));
    const parsed = request.schema.safeParse(await response.json());
    return parsed.success ? ok(parsed.data) : err(unanswered);
  } catch {
    if (!hasTimedOut(signal)) signal.throwIfAborted();
    return err(unanswered);
  }
}

function post(body?: unknown): RequestInit {
  if (body === undefined) return { method: "POST" };
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

export async function fetchSlots(
  basePath: string,
  range: { from: string; to: string },
  signal: AbortSignal,
): Promise<PublicAnswer<string[]>> {
  const path = `${basePath}/slots?${new URLSearchParams(range).toString()}`;
  const answer = await ask({ path, schema: slotsSchema }, signal);
  return answer.ok ? ok(answer.value.slots) : answer;
}

export async function requestEmailCode(
  token: string,
  email: string,
  signal: AbortSignal,
): Promise<PublicAnswer<true>> {
  const path = `${bookingApiPath(token)}/code`;
  const answer = await ask({ path, init: post({ email }), schema: doneSchema }, signal);
  return answer.ok ? ok(true) : answer;
}

export async function bookMeeting(
  token: string,
  details: BookingDetails,
  signal: AbortSignal,
): Promise<PublicAnswer<PublicBookingView>> {
  const request = { path: bookingApiPath(token), init: post(details), schema: bookingSchema };
  const answer = await ask(request, signal);
  return answer.ok ? ok(answer.value.booking) : answer;
}

export async function moveMeeting(
  token: string,
  start: string,
  signal: AbortSignal,
): Promise<PublicAnswer<PublicBookingView>> {
  const path = `${manageApiPath(token)}/reschedule`;
  const answer = await ask({ path, init: post({ start }), schema: bookingSchema }, signal);
  return answer.ok ? ok(answer.value.booking) : answer;
}

export async function cancelMeeting(
  token: string,
  signal: AbortSignal,
): Promise<PublicAnswer<true>> {
  const path = `${manageApiPath(token)}/cancel`;
  const answer = await ask({ path, init: post(), schema: doneSchema }, signal);
  return answer.ok ? ok(true) : answer;
}
