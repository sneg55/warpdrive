import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import type { ApiTokenHeaders } from "./auth";

const JSON_MEDIA_TYPE = "application/json";

export function headersOf(request: Request): ApiTokenHeaders {
  return {
    xApiToken: request.headers.get("x-api-token"),
    authorization: request.headers.get("authorization"),
  };
}

function isJsonContentType(contentType: string | null): boolean {
  const mediaType = contentType?.split(";")[0]?.trim().toLowerCase();
  return mediaType === JSON_MEDIA_TYPE;
}

export function firstIssueMessage(error: {
  issues: ReadonlyArray<{ message: string; path: ReadonlyArray<PropertyKey> }>;
}): string {
  const issue = error.issues[0];
  if (issue === undefined) return "input is invalid";
  const path = issue.path.map(String).join(".");
  return path.length > 0 ? `${path}: ${issue.message}` : issue.message;
}

export async function readJsonBody(
  request: Request,
  signal: AbortSignal,
): Promise<Result<unknown, AppError>> {
  signal.throwIfAborted();
  if (isJsonContentType(request.headers.get("content-type")) !== true) {
    return err(new AppError(ERROR_IDS.API_MEDIA_TYPE, "Content-Type must be application/json"));
  }
  let text: string;
  try {
    text = await request.text();
  } catch (cause) {
    return err(
      new AppError(ERROR_IDS.API_BODY_MALFORMED, "request body could not be read", {
        cause: String(cause),
      }),
    );
  }
  signal.throwIfAborted();
  try {
    return ok(JSON.parse(text));
  } catch {
    return err(new AppError(ERROR_IDS.API_BODY_MALFORMED, "request body is not valid JSON"));
  }
}
