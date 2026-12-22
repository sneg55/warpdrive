import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { buildOpenApiDocument, serializeOpenApiDocument } from "./openapi";

const ARTIFACT = fileURLToPath(new URL("./openapi.json", import.meta.url));

describe("OpenAPI document", () => {
  test("the committed artifact equals what the schemas generate", () => {
    const generated = serializeOpenApiDocument(buildOpenApiDocument());
    const committed = readFileSync(ARTIFACT, "utf8");
    expect(generated).toBe(committed);
  });

  test("the three v1 resources are documented with their methods", () => {
    const doc = buildOpenApiDocument();
    const paths = doc.paths ?? {};
    expect(Object.keys(paths).sort()).toEqual([
      "/api/v1/leads",
      "/api/v1/notes",
      "/api/v1/notes/{id}",
      "/api/v1/persons",
    ]);
    expect(Object.keys(paths["/api/v1/persons"] ?? {}).sort()).toEqual(["get", "post"]);
    expect(paths["/api/v1/leads"]?.post).toBeDefined();
    expect(Object.keys(paths["/api/v1/notes"] ?? {}).sort()).toEqual(["get", "post"]);
    expect(Object.keys(paths["/api/v1/notes/{id}"] ?? {}).sort()).toEqual(["get", "put"]);
  });

  test("note operations declare their parent visibility and not-found responses", () => {
    const doc = buildOpenApiDocument();
    for (const method of ["get", "post"] as const) {
      const responses = doc.paths?.["/api/v1/notes"]?.[method]?.responses ?? {};
      expect(Object.keys(responses)).toContain("404");
    }
    for (const method of ["get", "put"] as const) {
      const responses = doc.paths?.["/api/v1/notes/{id}"]?.[method]?.responses ?? {};
      expect(Object.keys(responses)).toContain("404");
    }
    const putResponses = doc.paths?.["/api/v1/notes/{id}"]?.put?.responses ?? {};
    expect(Object.keys(putResponses)).toContain("400");
  });

  test("every operation that reads a body declares the 413 for an oversized one", () => {
    const paths = buildOpenApiDocument().paths ?? {};
    const withBody = Object.values(paths)
      .flatMap((path) => [path.post, path.put])
      .filter((operation) => operation !== undefined);
    expect(withBody).toHaveLength(4);
    for (const operation of withBody)
      expect(Object.keys(operation.responses ?? {})).toContain("413");
  });

  test("person create declares the 404 it returns for an invisible organization", () => {
    const doc = buildOpenApiDocument();
    const responses = doc.paths?.["/api/v1/persons"]?.post?.responses ?? {};
    expect(Object.keys(responses)).toContain("404");
  });

  test("the shared error body component is registered", () => {
    const doc = buildOpenApiDocument();
    expect(doc.components?.schemas?.ErrorBody).toBeDefined();
  });

  test("a single security scheme is exposed so Swagger UI shows one authorization form", () => {
    const doc = buildOpenApiDocument();
    expect(Object.keys(doc.components?.securitySchemes ?? {})).toEqual(["ApiTokenHeader"]);
    expect(doc.security).toEqual([{ ApiTokenHeader: [] }]);
    expect(doc.info.description).toContain("Authorization: Bearer");
  });

  test("the lead create body defaults sourceOrigin to api", () => {
    const doc = buildOpenApiDocument();
    const post = doc.paths?.["/api/v1/leads"]?.post;
    const requestSchema = post?.requestBody as
      | {
          content?: {
            "application/json"?: {
              schema?: { properties?: Record<string, { default?: unknown }> };
            };
          };
        }
      | undefined;
    const body = requestSchema?.content?.["application/json"]?.schema;
    const properties = body?.properties;
    if (properties !== undefined) {
      expect(properties.sourceOrigin?.default).toBe("api");
    } else {
      const refName = (body as { $ref?: string } | undefined)?.$ref?.split("/").pop();
      expect(refName).toBe("LeadCreate");
      const component = doc.components?.schemas?.[refName ?? ""] as
        | { properties?: Record<string, { default?: unknown }> }
        | undefined;
      expect(component?.properties?.sourceOrigin?.default).toBe("api");
    }
  });

  test("request body examples avoid placeholder references", () => {
    const doc = buildOpenApiDocument();
    const leadBody = (
      doc.paths?.["/api/v1/leads"]?.post?.requestBody as
        | { content?: { "application/json"?: { example?: Record<string, unknown> } } }
        | undefined
    )?.content?.["application/json"];
    expect(leadBody?.example).toEqual({ title: "Contact form: Jane Doe" });

    const personBody = (
      doc.paths?.["/api/v1/persons"]?.post?.requestBody as
        | { content?: { "application/json"?: { example?: Record<string, unknown> } } }
        | undefined
    )?.content?.["application/json"];
    expect(personBody?.example).toEqual({
      name: "Jane Doe",
      emails: [{ label: "work", value: "jane@example.com" }],
    });
  });
});
