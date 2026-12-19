import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { captureServerError } from "@/features/observability/server";
import { apiErrorResponse } from "./http";

const CANCELLATION_NAMES = new Set(["AbortError", "TimeoutError"]);

function isCancellation(e: unknown): boolean {
  return e instanceof Error && CANCELLATION_NAMES.has(e.name);
}

export async function withApiBoundary(
  label: string,
  actorId: string,
  run: () => Promise<Response>,
  requestSignal: AbortSignal,
): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (requestSignal.aborted) throw e;
    console.error(`${label}: handler threw`, e);
    captureServerError(actorId, e, { action: label });
    if (isCancellation(e)) {
      return apiErrorResponse(
        new AppError(ERROR_IDS.API_REQUEST_TIMEOUT, `${label}: request timed out`),
      );
    }
    if (e instanceof AppError) return apiErrorResponse(e);
    return apiErrorResponse(new AppError(ERROR_IDS.API_INTERNAL_ERROR, `${label}: handler threw`));
  }
}
