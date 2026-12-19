import { describe, expect, test, vi } from "vitest";

const envState = vi.hoisted(() => ({
  NODE_ENV: "development" as "development" | "test" | "production",
}));
vi.mock("@/config/env", () => ({ env: envState }));

import { GET } from "./route";

function request(path: string): Request {
  return new Request(`http://localhost${path}`);
}

function context(asset?: string[]): { params: Promise<{ asset?: string[] }> } {
  return { params: Promise.resolve({ asset }) };
}

describe("GET /api/v1/docs", () => {
  test("serves the Swagger UI page in development", async () => {
    envState.NODE_ENV = "development";
    const res = await GET(request("/api/v1/docs"), context());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const body = await res.text();
    expect(body).toContain("SwaggerUIBundle");
    expect(body).toContain("/api/v1/openapi.json");
  });

  test("serves whitelisted Swagger UI assets from the same origin", async () => {
    envState.NODE_ENV = "development";
    const res = await GET(request("/api/v1/docs/swagger-ui.css"), context(["swagger-ui.css"]));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/css");
  });

  test("answers 404 for unknown assets", async () => {
    envState.NODE_ENV = "development";
    const res = await GET(request("/api/v1/docs/nope.txt"), context(["nope.txt"]));
    expect(res.status).toBe(404);
  });

  test("answers 404 outside development for the page and for assets", async () => {
    envState.NODE_ENV = "production";
    const page = await GET(request("/api/v1/docs"), context());
    expect(page.status).toBe(404);
    const asset = await GET(request("/api/v1/docs/swagger-ui.css"), context(["swagger-ui.css"]));
    expect(asset.status).toBe(404);
  });
});
