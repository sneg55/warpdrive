import type { AppError, ErrorId } from "@/constants/errorIds";
import type { Denial } from "./denial";
import type { Result } from "./result";

export interface ClientError {
  id: ErrorId;
  message?: never;
  detail?: string;
  resetAtMs?: number;
  guessesRemaining?: number;
  denial?: Denial;
}

export type ActionResult<Ok> = Result<Ok, ClientError>;

function denialOf(error: AppError): Denial | null {
  if (!("denial" in error)) return null;
  return (error as AppError & { denial: Denial | null }).denial;
}

export function clientErr(error: AppError): { ok: false; error: ClientError } {
  const denial = denialOf(error);
  return { ok: false, error: denial === null ? { id: error.id } : { id: error.id, denial } };
}

export function toClientResult<Ok>(result: Result<Ok, AppError>): ActionResult<Ok> {
  return result.ok ? result : clientErr(result.error);
}
