import { API_MAX_BODY_BYTES } from "@/constants/apiLimits";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import type { ApiTokenHeaders } from "./auth";

const JSON_MEDIA_TYPE = "application/json";
const ESCAPED_NUL = /(?<!\\)(?:\\\\)*\\u0000/;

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

function bodyTooLargeError(): AppError {
  return new AppError(
    ERROR_IDS.API_BODY_TOO_LARGE,
    `request body exceeds ${API_MAX_BODY_BYTES} bytes`,
  );
}

function declaredContentLength(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed < 0) return null;
  return parsed;
}

async function readBodyText(
  request: Request,
  signal: AbortSignal,
): Promise<Result<string, AppError>> {
  if (request.body === null) return ok("");
  const reader = request.body.getReader();
  const cancel = (): void => {
    reader.cancel(signal.reason).catch(() => undefined);
  };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder();
  let text = "";
  let totalBytes = 0;
  try {
    let chunk = await reader.read();
    while (!chunk.done) {
      totalBytes += chunk.value.byteLength;
      if (totalBytes > API_MAX_BODY_BYTES) {
        reader.cancel().catch(() => undefined);
        return err(bodyTooLargeError());
      }
      text += decoder.decode(chunk.value, { stream: true });
      chunk = await reader.read();
    }
    signal.throwIfAborted();
    return ok(text + decoder.decode());
  } catch (cause) {
    if (signal.aborted) throw cause;
    return err(
      new AppError(ERROR_IDS.API_BODY_MALFORMED, "request body could not be read", {
        cause: String(cause),
      }),
    );
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export async function readJsonBody(
  request: Request,
  signal: AbortSignal,
): Promise<Result<unknown, AppError>> {
  signal.throwIfAborted();
  if (isJsonContentType(request.headers.get("content-type")) !== true) {
    return err(new AppError(ERROR_IDS.API_MEDIA_TYPE, "Content-Type must be application/json"));
  }
  const declared = declaredContentLength(request.headers.get("content-length"));
  if (declared !== null && declared > API_MAX_BODY_BYTES) return err(bodyTooLargeError());
  const text = await readBodyText(request, signal);
  if (!text.ok) return text;
  signal.throwIfAborted();
  try {
    const value: unknown = JSON.parse(text.value);
    if (!ESCAPED_NUL.test(text.value)) return ok(value);
    return err(
      new AppError(ERROR_IDS.API_BODY_NUL_CHARACTER, "request body contains a NUL character"),
    );
  } catch {
    return err(new AppError(ERROR_IDS.API_BODY_MALFORMED, "request body is not valid JSON"));
  }
}
