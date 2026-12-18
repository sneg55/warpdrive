import { describe, expect, test, vi } from "vitest";

vi.mock("@/db/client", () => ({ db: {} }));

import { GET, POST } from "./route";

interface ApiErrorBody {
  ok: boolean;
  error: { id: string; message: string };
}

describe("/api/v1/persons route", () => {
  test("GET without a token answers 401 with the E_API_001 body", async () => {
    const res = await GET(new Request("http://localhost/api/v1/persons"));
    expect(res.status).toBe(401);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.ok).toBe(false);
    expect(body.error.id).toBe("E_API_001");
  });

  test("POST without a token answers 401 with the E_API_001 body", async () => {
    const res = await POST(
      new Request("http://localhost/api/v1/persons", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(401);
    const body = (await res.json()) as ApiErrorBody;
    expect(body.error.id).toBe("E_API_001");
  });

  test("GET answers 500 with the JSON error envelope when a dependency throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await GET(
        new Request("http://localhost/api/v1/persons?email=jane@example.com", {
          headers: { "x-api-token": `wd_AAAAAAAAAAAA_${"A".repeat(43)}` },
        }),
      );
      expect(res.status).toBe(500);
      const body = (await res.json()) as ApiErrorBody;
      expect(body.ok).toBe(false);
      expect(body.error.id).toBe("E_API_010");
    } finally {
      errorSpy.mockRestore();
    }
  });

  test("POST answers 500 with the JSON error envelope when a dependency throws", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const res = await POST(
        new Request("http://localhost/api/v1/persons", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-token": `wd_AAAAAAAAAAAA_${"A".repeat(43)}`,
          },
          body: "{}",
        }),
      );
      expect(res.status).toBe(500);
      const body = (await res.json()) as ApiErrorBody;
      expect(body.ok).toBe(false);
      expect(body.error.id).toBe("E_API_010");
    } finally {
      errorSpy.mockRestore();
    }
  });
});
