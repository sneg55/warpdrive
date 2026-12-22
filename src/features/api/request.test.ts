import { describe, expect, test } from "vitest";
import { API_MAX_BODY_BYTES } from "@/constants/apiLimits";
import { ERROR_IDS } from "@/constants/errorIds";
import { readJsonBody } from "./request";

const STALL_OBSERVATION_MS = 1000;
const ABORT_AFTER_MS = 50;

function stalledJsonRequest(): Request {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"title":'));
    },
  });
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    duplex: "half",
  };
  return new Request("http://localhost/api/v1/leads", init);
}

function chunkedJsonRequest(chunks: readonly string[]): Request {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
    },
  });
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    duplex: "half",
  };
  return new Request("http://localhost/api/v1/leads", init);
}

describe("readJsonBody", () => {
  test("parses a complete JSON body", async () => {
    const request = new Request("http://localhost/api/v1/leads", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: '{"title":"Contact form"}',
    });
    const result = await readJsonBody(request, AbortSignal.timeout(1000));
    expect(result).toEqual({ ok: true, value: { title: "Contact form" } });
  });

  test("stops reading a stalled body when the request signal aborts", async () => {
    const outcome = await Promise.race([
      readJsonBody(stalledJsonRequest(), AbortSignal.timeout(ABORT_AFTER_MS)).then(
        () => "resolved",
        () => "rejected",
      ),
      new Promise<string>((resolve) =>
        setTimeout(() => resolve("still reading"), STALL_OBSERVATION_MS),
      ),
    ]);
    expect(outcome).toBe("rejected");
  });

  test("rejects a streamed body whose byte count crosses the limit mid-stream", async () => {
    const half = "x".repeat(Math.ceil(API_MAX_BODY_BYTES / 2));
    const request = chunkedJsonRequest([`{"title":"`, half, half, half, `"}`]);
    const result = await readJsonBody(request, AbortSignal.timeout(1000));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.id).toBe(ERROR_IDS.API_BODY_TOO_LARGE);
  });

  test("rejects a declared content-length over the limit without reading the body", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"title":'));
      },
    });
    const init: RequestInit & { duplex: "half" } = {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(API_MAX_BODY_BYTES + 1),
      },
      body,
      duplex: "half",
    };
    const request = new Request("http://localhost/api/v1/leads", init);
    const result = await readJsonBody(request, AbortSignal.timeout(1000));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.id).toBe(ERROR_IDS.API_BODY_TOO_LARGE);
  });
});
