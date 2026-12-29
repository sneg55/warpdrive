import { afterEach, expect, it, vi } from "vitest";

const { captureRequestErrorFn } = vi.hoisted(() => ({ captureRequestErrorFn: vi.fn() }));
vi.mock("@/features/observability/requestError", () => ({
  captureRequestError: captureRequestErrorFn,
}));
vi.mock("@/jobs/appInstrumentation", () => ({ startAppBoss: vi.fn() }));
vi.mock("@/jobs/boss", () => ({ setBoss: vi.fn() }));

import { onRequestError } from "./instrumentation";

const request = { path: "/dashboard", method: "GET", headers: {} };
const context = {
  routerKind: "App Router",
  routePath: "/dashboard",
  routeType: "render",
  revalidateReason: undefined,
} as const;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it("onRequestError forwards a Node.js server error to the capture helper", async () => {
  vi.stubEnv("NEXT_RUNTIME", "nodejs");
  const error = new Error("render failed");
  await onRequestError(error, request, context);
  expect(captureRequestErrorFn).toHaveBeenCalledWith(error, request, context);
});

it("onRequestError skips the edge runtime, where posthog-node cannot load", async () => {
  vi.stubEnv("NEXT_RUNTIME", "edge");
  await onRequestError(new Error("x"), request, context);
  expect(captureRequestErrorFn).not.toHaveBeenCalled();
});
