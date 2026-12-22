import { describe, expect, test } from "vitest";
import { GET } from "./route";

describe("GET /api/v1/openapi.json", () => {
  test("serves the OpenAPI document as JSON", async () => {
    const res = GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(body.openapi).toBe("3.1.0");
    expect(Object.keys(body.paths).sort()).toEqual([
      "/api/v1/deals",
      "/api/v1/deals/{id}",
      "/api/v1/leads",
      "/api/v1/lost-reasons",
      "/api/v1/notes",
      "/api/v1/notes/{id}",
      "/api/v1/organizations",
      "/api/v1/organizations/{id}",
      "/api/v1/persons",
      "/api/v1/pipelines",
      "/api/v1/pipelines/{id}/stages",
    ]);
  });
});
