import { z } from "zod";
import { AppError, ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import type { RateLimitName } from "@/constants/rateLimits";
import { SCHEDULING_LIMITS } from "@/constants/scheduling";
import { db } from "@/db/client";
import { apiErrorStatus, apiJsonResponse } from "@/features/api/http";
import { causeOf } from "@/lib/causeOf";
import type { RateLimitResult } from "@/server/rateLimit";
import { checkRateLimit, checkRateLimitKey } from "@/server/rateLimitGuard";
import { err, ok, type Result } from "@/types/result";
import { isPublicToken } from "./bookingAddress";
import { resolveCalendarVia } from "./google/access";
import type { SchedulingDeps } from "./offered";
import { type BookingViewSource, type PublicBookingView, publicBookingView } from "./publicView";
import { busyRangeInput } from "./schemas";
import type { Interval } from "./slots";

export const REQUEST_TIMEOUT_MS = 20_000;

const LIMITS_BY_KIND = {
  slots: { ip: "bookingSlotsIp", link: "bookingSlotsLink" },
  write: { ip: "bookingWriteIp", link: "bookingWriteLink" },
  code: { ip: "bookingCodeIp", link: "bookingCodeLink" },
} as const satisfies Record<string, { ip: RateLimitName; link: RateLimitName }>;

const SHOWN_IDS: ReadonlySet<ErrorId> = new Set<ErrorId>([
  ERROR_IDS.SCHED_INPUT_INVALID,
  ERROR_IDS.SCHED_QUESTIONS_CHANGED,
  ERROR_IDS.SCHED_UNAVAILABLE,
  ERROR_IDS.SCHED_SLOT_TAKEN,
  ERROR_IDS.SCHED_LINK_CLOSED,
  ERROR_IDS.SCHED_TOO_MANY_BOOKINGS,
  ERROR_IDS.SCHED_BOOKING_CANCELLED,
  ERROR_IDS.SCHED_BOOKING_STARTED,
  ERROR_IDS.SCHED_RATE_LIMITED,
  ERROR_IDS.SCHED_CODE_REQUIRED,
  ERROR_IDS.SCHED_CODE_WRONG,
  ERROR_IDS.SCHED_TOO_MANY_CODES,
  ERROR_IDS.SCHED_CODE_NOT_SENT,
  ERROR_IDS.API_MEDIA_TYPE,
  ERROR_IDS.API_BODY_MALFORMED,
  ERROR_IDS.API_BODY_NUL_CHARACTER,
  ERROR_IDS.API_BODY_TOO_LARGE,
]);

export interface TokenContext {
  params: Promise<{ token: string }>;
}

type PublicSuccess = { slots: string[] } | { booking: PublicBookingView } | Record<string, never>;

function refused(id: ErrorId, status = apiErrorStatus(id)): Response {
  return apiJsonResponse({ ok: false, error: { id } }, status);
}

function rateLimited({ retryAfterSeconds }: RateLimitResult): Response {
  const response = refused(ERROR_IDS.SCHED_RATE_LIMITED);
  response.headers.set("retry-after", String(Math.max(1, retryAfterSeconds)));
  return response;
}

export function methodNotAllowed(allow: string): Response {
  const response = refused(ERROR_IDS.SCHED_UNAVAILABLE, 405);
  response.headers.set("allow", allow);
  return response;
}

export async function answerPublic(
  a: {
    route: string;
    kind: keyof typeof LIMITS_BY_KIND;
    request: Request;
    context: TokenContext;
  },
  handle: (token: string, signal: AbortSignal) => Promise<Result<PublicSuccess, AppError>>,
): Promise<Response> {
  try {
    const { token } = await a.context.params;
    const names = LIMITS_BY_KIND[a.kind];
    const byIp = checkRateLimit(names.ip, a.request.headers);
    if (!byIp.allowed) return rateLimited(byIp);
    if (!isPublicToken(token)) return refused(ERROR_IDS.SCHED_UNAVAILABLE);
    const byLink = checkRateLimitKey(names.link, token);
    if (!byLink.allowed) return rateLimited(byLink);
    const result = await handle(token, AbortSignal.timeout(REQUEST_TIMEOUT_MS));
    if (result.ok) return apiJsonResponse({ ok: true, ...result.value }, 200);
    const { id } = result.error;
    if (SHOWN_IDS.has(id)) return refused(id);
    console.error("public booking request refused", { route: a.route, id });
    return refused(ERROR_IDS.SCHED_UNAVAILABLE);
  } catch (error) {
    console.error("public booking request failed", { route: a.route, cause: causeOf(error) });
    return refused(ERROR_IDS.SCHED_UNAVAILABLE, 500);
  }
}

export function publicDeps(): SchedulingDeps {
  return { resolveCalendar: resolveCalendarVia(db), now: () => new Date() };
}

const slotRange = busyRangeInput.refine(
  ({ start, end }) =>
    start.getUTCFullYear() >= SCHEDULING_LIMITS.startYearMin &&
    end.getUTCFullYear() <= SCHEDULING_LIMITS.startYearMax,
);

export function parseSlotRange(request: Request): Result<Interval, AppError> {
  const query = Object.fromEntries(new URL(request.url).searchParams);
  const parsed = slotRange.safeParse(query);
  if (parsed.success) return ok(parsed.data);
  return err(new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "invalid slot range"));
}

const rescheduleBody = z.object({ start: z.string() });

export function parseRescheduleBody(body: unknown): Result<{ start: string }, AppError> {
  const parsed = rescheduleBody.safeParse(body);
  if (parsed.success) return ok(parsed.data);
  return err(new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "invalid reschedule request"));
}

export function slotsAnswer(slots: Result<Date[], AppError>) {
  return slots.ok ? ok({ slots: slots.value.map((slot) => slot.toISOString()) }) : slots;
}

export function bookingAnswer(source: BookingViewSource) {
  return ok({ booking: publicBookingView(source, new Date()) });
}
