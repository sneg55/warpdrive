import { afterEach, describe, expect, it, vi } from "vitest";
import { createGmailClient } from "./gmailClient";

function stubFetch(res: Response): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(res)),
  );
}

async function failedContext(): Promise<Record<string, unknown> | undefined> {
  const r = await createGmailClient("token").getProfile({ signal: AbortSignal.timeout(5000) });
  if (r.ok) throw new Error("expected a failure");
  return r.error.context;
}

afterEach(() => vi.unstubAllGlobals());

describe("gmailFetch failure context", () => {
  it("maps a 429 with a Google error body and Retry-After into reason and retryAfterSeconds", async () => {
    stubFetch(
      new Response(
        JSON.stringify({
          error: {
            code: 429,
            status: "RESOURCE_EXHAUSTED",
            errors: [{ reason: "userRateLimitExceeded", message: "secret text" }],
          },
        }),
        { status: 429, statusText: "Too Many Requests", headers: { "Retry-After": "120" } },
      ),
    );
    expect(await failedContext()).toEqual({
      status: 429,
      statusText: "Too Many Requests",
      reason: "userRateLimitExceeded",
      retryAfterSeconds: 120,
    });
  });

  it("falls back to error.status when there is no errors array", async () => {
    stubFetch(
      new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), { status: 429 }),
    );
    const context = await failedContext();
    expect(context?.reason).toBe("RESOURCE_EXHAUSTED");
    expect(context?.retryAfterSeconds).toBeNull();
  });

  it("gives nulls for a non-JSON body without throwing", async () => {
    stubFetch(new Response("<html>quota</html>", { status: 429 }));
    const context = await failedContext();
    expect(context?.reason).toBeNull();
    expect(context?.retryAfterSeconds).toBeNull();
  });

  it("gives a null reason for JSON of an unexpected shape", async () => {
    stubFetch(new Response(JSON.stringify({ error: "nope" }), { status: 500 }));
    expect((await failedContext())?.reason).toBeNull();
  });

  it("never copies the response body into the failure context", async () => {
    stubFetch(
      new Response(
        JSON.stringify({ error: { errors: [{ reason: "x", message: "private mail" }] } }),
        {
          status: 403,
        },
      ),
    );
    expect(JSON.stringify(await failedContext())).not.toContain("private mail");
  });
});
