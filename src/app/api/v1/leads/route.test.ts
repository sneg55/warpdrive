import { describe, expect, test, vi } from "vitest";

vi.mock("@/db/client", () => ({ db: {} }));

import { POST } from "./route";

interface ApiErrorBody {
  ok: boolean;
  error: { id: string; message: string };
}

describe("/api/v1/leads route", () => {
  test("POST without a token answers 401 with the E_API_001 body", async () => {
    const res = await POST(
      new Request("http://localhost/api/v1/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.ok).toBe(false);
    expect(body.error.id).toBe("E_API_001");
  });
});
