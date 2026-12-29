import type { Instrumentation } from "next";
import { captureServerError } from "./server";
import { requestsNoTracking } from "./serverTimingPrivacy";
import { isTelemetryFreePath } from "./telemetryConfig";

function digestOf(error: unknown): string {
  if (error !== null && typeof error === "object" && "digest" in error) {
    return typeof error.digest === "string" ? error.digest : "";
  }
  return "";
}

type OnRequestErrorArgs = Parameters<Instrumentation.onRequestError>;

function headersOf(request: OnRequestErrorArgs[1]): Pick<Headers, "get"> {
  return {
    get: (name) => {
      const value = request.headers[name];
      return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
    },
  };
}

export function captureRequestError(
  error: OnRequestErrorArgs[0],
  request: OnRequestErrorArgs[1],
  context: OnRequestErrorArgs[2],
): void {
  if (isTelemetryFreePath(request.path) || requestsNoTracking(headersOf(request))) return;
  captureServerError(null, error, {
    route: context.routePath,
    kind: `server.${context.routeType}`,
    renderSource: context.renderSource ?? "",
    digest: digestOf(error),
  });
}
