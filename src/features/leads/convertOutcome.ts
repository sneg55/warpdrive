import { ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import type { ClientError } from "@/types/actionResult";
import { asClientError, type ReportedError } from "@/types/reportedError";
import { convertErrorMessage } from "./inbox/convertErrorMessage";

export type ConvertSurface = "banner" | "dialog";

export type ConvertOutcome =
  | { ok: true }
  | { ok: false; id: ErrorId; error?: ClientError; message: string };

export function convertFailure(reported: ReportedError): ConvertOutcome {
  const error: ClientError = asClientError(reported) ?? { id: ERROR_IDS.UI_ERROR_UNIDENTIFIED };
  return { ok: false, id: error.id, error, message: convertErrorMessage(error) };
}
