import { describe, expect, test } from "vitest";

import { GET, PUT } from "./route";

interface ApiErrorBody {
  ok: boolean;
  error: { id: string; message: string };
}

describe("/api/v1/notes/{id} route", () => {
  test("GET without a token answers 401 with the E_API_001 body", async () => {
    const res = await GET(new Request("http://localhost/api/v1/notes/x"), {
      params: Promise.resolve({ id: "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21" }),
    });
    expect(res.status).toBe(401);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.ok).toBe(false);
    expect(body.error.id).toBe("E_API_001");
  });

  test("PUT without a token answers 401 with the E_API_001 body", async () => {
    const res = await PUT(
      new Request("http://localhost/api/v1/notes/x", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
      { params: Promise.resolve({ id: "b15f0e64-8d1c-4f3a-9e2b-6a7c5d4e3f21" }) },
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.id).toBe("E_API_001");
  });
});
