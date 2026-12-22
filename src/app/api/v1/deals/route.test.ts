import { describe, expect, test } from "vitest";

import { GET, POST } from "./route";

describe("/api/v1/deals route", () => {
  test("GET without a token answers 401 with the E_API_001 body", async () => {
    const res = await GET(new Request("http://localhost/api/v1/deals"));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: { id: "E_API_001" } });
  });

  test("POST without a token answers 401 with the E_API_001 body", async () => {
    const res = await POST(
      new Request("http://localhost/api/v1/deals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: { id: "E_API_001" } });
  });
});
