import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { isSwaggerAsset, readSwaggerAsset, swaggerUiHtml } from "./swaggerUi";

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

describe("dev Swagger UI helpers", () => {
  test("the HTML page boots Swagger UI against the same-origin OpenAPI document", () => {
    const html = swaggerUiHtml();
    expect(html).toContain("/api/v1/docs/swagger-ui.css");
    expect(html).toContain("/api/v1/docs/swagger-ui-bundle.js");
    expect(html).toContain("/api/v1/docs/swagger-ui-standalone-preset.js");
    expect(html).toContain("/api/v1/openapi.json");
    expect(html).toContain("SwaggerUIBundle");
  });

  test("only whitelisted Swagger UI assets are served", async () => {
    expect(isSwaggerAsset("swagger-ui.css")).toBe(true);
    expect(isSwaggerAsset("swagger-ui-bundle.js")).toBe(true);
    expect(isSwaggerAsset("swagger-ui-standalone-preset.js")).toBe(true);
    expect(isSwaggerAsset("../../package.json")).toBe(false);
    expect(isSwaggerAsset("absolute-path.js")).toBe(false);
    expect(await readSwaggerAsset("../package.json", SIG())).toBeNull();
  });

  test("the stylesheet and bundle are served with their content types", async () => {
    const css = await readSwaggerAsset("swagger-ui.css", SIG());
    expect(css?.status).toBe(200);
    expect(css?.headers.get("content-type")).toContain("text/css");
    expect(((await css?.text()) ?? "").length).toBeGreaterThan(100);

    const js = await readSwaggerAsset("swagger-ui-bundle.js", SIG());
    expect(js?.status).toBe(200);
    expect(js?.headers.get("content-type")).toContain("javascript");
    expect(((await js?.text()) ?? "").length).toBeGreaterThan(100);
  });

  test("assets resolve from the given project root, not the module URL", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "wd-swagger-"));
    try {
      const packageDir = path.join(root, "node_modules", "swagger-ui-dist");
      await mkdir(packageDir, { recursive: true });
      await writeFile(path.join(root, "package.json"), "{}");
      await writeFile(path.join(packageDir, "package.json"), "{}");
      await writeFile(path.join(packageDir, "swagger-ui.css"), "fixture-css-from-project-root");
      const res = await readSwaggerAsset("swagger-ui.css", SIG(), root);
      expect(res?.status).toBe(200);
      expect(await res?.text()).toBe("fixture-css-from-project-root");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
