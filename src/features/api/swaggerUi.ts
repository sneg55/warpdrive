import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const ASSET_TYPES: ReadonlyMap<string, string> = new Map([
  ["swagger-ui.css", "text/css; charset=utf-8"],
  ["swagger-ui-bundle.js", "application/javascript; charset=utf-8"],
  ["swagger-ui-standalone-preset.js", "application/javascript; charset=utf-8"],
  ["favicon-16x16.png", "image/png"],
  ["favicon-32x32.png", "image/png"],
]);

export function isSwaggerAsset(name: string): boolean {
  return ASSET_TYPES.has(name);
}

export function swaggerUiDir(projectRoot: string): string {
  const requireFromRoot = createRequire(path.join(projectRoot, "package.json"));
  return path.dirname(requireFromRoot.resolve("swagger-ui-dist/package.json"));
}

export async function readSwaggerAsset(
  name: string,
  signal: AbortSignal,
  projectRoot: string = process.cwd(),
): Promise<Response | null> {
  const contentType = ASSET_TYPES.get(name);
  if (contentType === undefined) return null;
  signal.throwIfAborted();
  const bytes = await readFile(path.join(swaggerUiDir(projectRoot), name), { signal });
  signal.throwIfAborted();
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "content-type": contentType, "cache-control": "no-store" },
  });
}

export function swaggerUiHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Warpdrive API docs</title>
    <link rel="stylesheet" href="/api/v1/docs/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="/api/v1/docs/swagger-ui-bundle.js"></script>
    <script src="/api/v1/docs/swagger-ui-standalone-preset.js"></script>
    <script>
      window.onload = function () {
        window.ui = SwaggerUIBundle({
          url: "/api/v1/openapi.json",
          dom_id: "#swagger-ui",
          presets: [SwaggerUIBundle.presets.apis, SwaggerUIStandalonePreset],
          layout: "StandaloneLayout",
          tryItOutEnabled: true
        });
      };
    </script>
  </body>
</html>
`;
}
