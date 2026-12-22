import { describe, expect, test } from "vitest";

import { GET, PATCH } from "./route";

const context = { params: Promise.resolve({ id: "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21" }) };

describe("/api/v1/deals/{id} route", () => {
  test("GET without a token answers 401 with the E_API_001 body", async () => {
    const res = await GET(new Request("http://localhost/api/v1/deals/x"), context);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: { id: "E_API_001" } });
  });

  test("PATCH without a token answers 401 with the E_API_001 body", async () => {
    const res = await PATCH(
      new Request("http://localhost/api/v1/deals/x", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
      context,
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: { id: "E_API_001" } });
  });
});
