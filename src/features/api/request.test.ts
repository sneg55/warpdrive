import { describe, expect, test } from "vitest";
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
});
