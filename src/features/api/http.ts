import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import { API_RESPONSE_CACHE_CONTROL } from "@/constants/apiResponse";
import { AppError, ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import { extensionErrorDetail } from "@/lib/extensionErrors";

export type ApiScope = "read" | "write";

const STATUS_BY_ID: ReadonlyMap<string, number> = new Map<string, number>([
  [ERROR_IDS.API_TOKEN_INVALID, 401],
  [ERROR_IDS.API_TOKEN_REVOKED, 401],
  [ERROR_IDS.API_SCOPE_DENIED, 403],
  [ERROR_IDS.API_MEDIA_TYPE, 415],
  [ERROR_IDS.API_QUERY_INVALID, 400],
  [ERROR_IDS.API_BODY_MALFORMED, 400],
  [ERROR_IDS.API_BODY_NUL_CHARACTER, 400],
  [ERROR_IDS.API_BODY_TOO_LARGE, 413],
  [ERROR_IDS.API_TOKEN_NOT_FOUND, 404],
  [ERROR_IDS.API_TOKEN_INPUT_INVALID, 400],
  [ERROR_IDS.NOTE_NOT_FOUND, 404],
  [ERROR_IDS.NOTE_INPUT_INVALID, 400],
  [ERROR_IDS.CONTACT_NOT_FOUND, 404],
  [ERROR_IDS.CONTACT_ADDRESS_INVALID, 400],
  [ERROR_IDS.DEAL_NOT_FOUND, 404],
  [ERROR_IDS.DEAL_STAGE_MISMATCH, 400],
  [ERROR_IDS.DEAL_LOST_REASON_INVALID, 400],
  [ERROR_IDS.DEAL_LOST_REASON_MISSING, 400],
  [ERROR_IDS.DEAL_STATUS_TRANSITION_INVALID, 409],
  [ERROR_IDS.DEAL_INPUT_INVALID, 400],
  [ERROR_IDS.PIPELINE_NOT_FOUND, 404],
  [ERROR_IDS.LEAD_NOT_FOUND, 404],
  [ERROR_IDS.CONTACT_CREATE_INPUT_INVALID, 400],
  [ERROR_IDS.CONTACT_UPDATE_INPUT_INVALID, 400],
  [ERROR_IDS.LEAD_UPDATE_INPUT_INVALID, 400],
  [ERROR_IDS.LEAD_CREATE_INPUT_INVALID, 400],
  [ERROR_IDS.CF_VALUE_INVALID, 400],
  [ERROR_IDS.CF_INPUT_INVALID, 400],
  [ERROR_IDS.USER_NOT_FOUND, 404],
  [ERROR_IDS.SCHED_INPUT_INVALID, 400],
  [ERROR_IDS.SCHED_QUESTIONS_CHANGED, 409],
  [ERROR_IDS.SCHED_UNAVAILABLE, 404],
  [ERROR_IDS.SCHED_SLOT_TAKEN, 409],
  [ERROR_IDS.SCHED_LINK_CLOSED, 409],
  [ERROR_IDS.SCHED_TOO_MANY_BOOKINGS, 429],
  [ERROR_IDS.SCHED_BOOKING_CANCELLED, 409],
  [ERROR_IDS.SCHED_BOOKING_STARTED, 409],
  [ERROR_IDS.SCHED_RATE_LIMITED, 429],
  [ERROR_IDS.SCHED_CODE_REQUIRED, 409],
  [ERROR_IDS.SCHED_CODE_WRONG, 409],
  [ERROR_IDS.SCHED_TOO_MANY_CODES, 429],
  [ERROR_IDS.SCHED_CODE_NOT_SENT, 424],
  [ERROR_IDS.API_INTERNAL_ERROR, 500],
  [ERROR_IDS.API_REQUEST_TIMEOUT, 504],
]);

function extensionErrorStatus(id: ErrorId): number | undefined {
  const code = extensionErrorDetail(id)?.code;
  return code === undefined ? undefined : getHTTPStatusCodeFromError(new TRPCError({ code }));
}

export function apiErrorStatus(id: ErrorId): number {
  if (id.startsWith("E_PERM_")) return 403;
  return STATUS_BY_ID.get(id) ?? extensionErrorStatus(id) ?? 500;
}

export interface ApiErrorBody {
  ok: false;
  error: { id: ErrorId; message: string };
}

export function apiErrorBody(error: AppError): ApiErrorBody {
  return { ok: false, error: { id: error.id, message: error.message } };
}

export function apiErrorResponse(error: AppError): Response {
  return Response.json(apiErrorBody(error), {
    status: apiErrorStatus(error.id),
    headers: { "cache-control": API_RESPONSE_CACHE_CONTROL },
  });
}

export function apiJsonResponse(value: unknown, status: number): Response {
  return Response.json(value, {
    status,
    headers: { "cache-control": API_RESPONSE_CACHE_CONTROL },
  });
}

export function scopeDenied(scopes: readonly string[], scope: ApiScope): AppError | null {
  if (scopes.includes(scope)) return null;
  return new AppError(ERROR_IDS.API_SCOPE_DENIED, `API token lacks the ${scope} scope`);
}
