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

function jsonRequest(body: string): Request {
  return new Request("http://localhost/api/v1/leads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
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

  test.each([
    ["a value", '{"title":"a\\u0000b"}'],
    ["a nested value", '{"customFields":{"notes":["ok","\\u0000"]}}'],
    ["a value after an escaped backslash", '{"title":"\\\\\\u0000"}'],
    ["a key", '{"customFields":{"a\\u0000b":1}}'],
  ])("refuses a NUL character in %s", async (_name, body) => {
    const result = await readJsonBody(jsonRequest(body), AbortSignal.timeout(1000));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.id).toBe(ERROR_IDS.API_BODY_NUL_CHARACTER);
  });

  test("accepts text that spells out the NUL escape", async () => {
    const body = JSON.stringify({ title: "\\u0000" });
    const result = await readJsonBody(jsonRequest(body), AbortSignal.timeout(1000));
    expect(result).toEqual({ ok: true, value: { title: "\\u0000" } });
  });

  test("accepts a deeply nested body", async () => {
    const depth = 100_000;
    const body = `{"extra":${"[".repeat(depth)}${"]".repeat(depth)}}`;
    const result = await readJsonBody(jsonRequest(body), AbortSignal.timeout(5000));
    expect(result.ok).toBe(true);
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
