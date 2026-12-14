import type { ClientError } from "./actionResult";

export type ReportedError = string | ClientError;

export function asClientError(error: ReportedError | undefined): ClientError | undefined {
  if (error === undefined) return undefined;
  return typeof error === "string" ? { id: error } : error;
}
