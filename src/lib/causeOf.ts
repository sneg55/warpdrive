import { AppError } from "@/constants/errorIds";
import { pgErrorCode } from "./pgErrorCode";

export function causeOf(error: unknown): string {
  if (error instanceof AppError) return error.id;
  const code = pgErrorCode(error);
  if (code !== undefined) return code;
  return error instanceof Error ? error.constructor.name : typeof error;
}
