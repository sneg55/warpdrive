import { type ErrorId, isErrorId } from "@/constants/errorIds";
import type { ClientError } from "./actionResult";

export type ReportedError = ErrorId | ClientError;

export function asClientError(error: ReportedError | undefined): ClientError | undefined {
  if (error === undefined) return undefined;
  return typeof error === "string" ? { id: error } : error;
}

export function thrownErrorId(thrown: unknown): ErrorId | undefined {
  if (typeof thrown !== "object" || thrown === null || !("message" in thrown)) return undefined;
  return isErrorId(thrown.message) ? thrown.message : undefined;
}
