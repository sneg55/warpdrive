import type { ClientError } from "@/types/actionResult";
import { asClientError, type ReportedError } from "@/types/reportedError";
import { convertErrorMessage } from "./inbox/convertErrorMessage";

export type ConvertSurface = "banner" | "dialog";

export type ConvertOutcome =
  | { ok: true }
  | { ok: false; id: string; error?: ClientError; message: string };

export function convertFailure(reported: ReportedError): ConvertOutcome {
  const error = asClientError(reported) ?? { id: "" };
  return { ok: false, id: error.id, error, message: convertErrorMessage(error) };
}
