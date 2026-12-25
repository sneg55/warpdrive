import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { readJson } from "@/features/email/provider/agenticHttp";
import { errorResponseSchema } from "./schemas";

export type CalendarOperation = "freeBusy" | "get" | "insert" | "patch" | "remove";

const API_DISABLED_REASONS = new Set(["accessNotConfigured", "SERVICE_DISABLED"]);
const RATE_LIMIT_REASONS = new Set([
  "rateLimitExceeded",
  "userRateLimitExceeded",
  "quotaExceeded",
  "RATE_LIMIT_EXCEEDED",
  "RESOURCE_EXHAUSTED",
]);
const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const GONE = 410;
const TOO_MANY_REQUESTS = 429;
const SERVER_ERROR = 500;
const EVENT_OPERATIONS = new Set<CalendarOperation>(["get", "patch", "remove"]);

export function calendarUnavailable(context: Record<string, unknown> = {}): AppError {
  return new AppError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, "calendar is unavailable", context);
}

export function eventGone(): AppError {
  return new AppError(ERROR_IDS.SCHED_EVENT_GONE, "calendar event is gone");
}

export function neverExisted(error: AppError): boolean {
  return error.id === ERROR_IDS.SCHED_EVENT_GONE && error.context?.status === NOT_FOUND;
}

function errorIdFor(operation: CalendarOperation, status: number, reasons: string[]) {
  if (status === UNAUTHORIZED || status === TOO_MANY_REQUESTS || status >= SERVER_ERROR) {
    return ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE;
  }
  if (status === FORBIDDEN) {
    if (reasons.some((r) => API_DISABLED_REASONS.has(r))) {
      return ERROR_IDS.SCHED_CALENDAR_API_DISABLED;
    }
    if (reasons.some((r) => RATE_LIMIT_REASONS.has(r))) {
      return ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE;
    }
  }
  if ((status === NOT_FOUND || status === GONE) && EVENT_OPERATIONS.has(operation)) {
    return ERROR_IDS.SCHED_EVENT_GONE;
  }
  if (status === CONFLICT && operation === "insert") return ERROR_IDS.SCHED_EVENT_EXISTS;
  return ERROR_IDS.SCHED_CALENDAR_DENIED;
}

export async function failureFromResponse(
  operation: CalendarOperation,
  res: Response,
): Promise<AppError> {
  const parsed = errorResponseSchema.safeParse(await readJson(res));
  const listed = parsed.success
    ? [
        ...(parsed.data.error.details ?? []),
        ...(parsed.data.error.errors ?? []),
        { reason: parsed.data.error.status },
      ]
    : [];
  const reasons = listed.flatMap((entry) => (entry.reason === undefined ? [] : [entry.reason]));
  const id = errorIdFor(operation, res.status, reasons);
  return new AppError(id, "calendar call failed", {
    status: res.status,
    reason: reasons[0] ?? null,
  });
}
