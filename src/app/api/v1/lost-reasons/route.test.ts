import { describe, expect, test } from "vitest";

import { GET } from "./route";

describe("/api/v1/lost-reasons route", () => {
  test("GET without a token answers 401 with the E_API_001 body", async () => {
    const res = await GET(new Request("http://localhost/api/v1/lost-reasons"));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: { id: "E_API_001" } });
  });
});
