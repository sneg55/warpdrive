import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";

vi.mock("@/features/observability/server", () => ({ captureServerError: vi.fn() }));

import { withApiBoundary } from "./boundary";

const liveSignal = (): AbortSignal => new AbortController().signal;

interface ApiErrorBody {
  ok: boolean;
  error: { id: string; message: string };
}

describe("withApiBoundary", () => {
  it("passes a successful response through untouched", async () => {
    const response = new Response("{}", { status: 201 });
    const result = await withApiBoundary("t", "api", () => Promise.resolve(response), liveSignal());
    expect(result).toBe(response);
  });

  it("keeps a thrown AppError id and status in the envelope", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const thrown = new AppError(ERROR_IDS.LEAD_NOT_FOUND, "Lead not found");
    const result = await withApiBoundary("t", "api", () => Promise.reject(thrown), liveSignal());
    expect(result.status).toBe(404);
    expect((await result.json()) as ApiErrorBody).toEqual({
      ok: false,
      error: { id: "E_LEAD_001", message: "Lead not found" },
    });
  });

  it("turns a thrown generic error into a 500 envelope", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await withApiBoundary(
      "t",
      "api",
      () => Promise.reject(new Error("connection lost")),
      liveSignal(),
    );
    expect(result.status).toBe(500);
    const body = (await result.json()) as ApiErrorBody;
    expect(body.ok).toBe(false);
    expect(body.error.id).toBe("E_API_010");
    expect(body.error.message.length).toBeGreaterThan(0);
  });

  it("turns a thrown ZodError into a 500 envelope", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await withApiBoundary(
      "t",
      "api",
      () => Promise.reject(new z.ZodError([])),
      liveSignal(),
    );
    expect(result.status).toBe(500);
    const body = (await result.json()) as ApiErrorBody;
    expect(body.error.id).toBe("E_API_010");
  });

  it("answers 504 when the internal timeout aborts a live request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const timeout = new DOMException("timed out", "TimeoutError");
    const result = await withApiBoundary("t", "api", () => Promise.reject(timeout), liveSignal());
    expect(result.status).toBe(504);
    const body = (await result.json()) as ApiErrorBody;
    expect(body.ok).toBe(false);
    expect(body.error.id).toBe("E_API_011");
  });

  it("rethrows the abort when the client request itself is gone", async () => {
    const controller = new AbortController();
    const abort = new DOMException("client went away", "AbortError");
    controller.abort(abort);
    await expect(
      withApiBoundary("t", "api", () => Promise.reject(abort), controller.signal),
    ).rejects.toBe(abort);
  });
});
