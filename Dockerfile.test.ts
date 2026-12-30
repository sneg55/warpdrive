import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { classifyTests } from "./vitest.classify.mts";

const dockerfile = readFileSync(new URL("./Dockerfile", import.meta.url), "utf8");
const deployWorkflowPath = new URL("./.github/workflows/deploy.yml", import.meta.url);
const hasDeployWorkflow = existsSync(deployWorkflowPath);
const workflow = hasDeployWorkflow ? readFileSync(deployWorkflowPath, "utf8") : "";

function stage(name: string): string {
  const stages = dockerfile.split(/^FROM .+ AS /m);
  const found = stages.find((s) => s.startsWith(name));
  if (found === undefined) throw new Error(`no such Dockerfile stage: ${name}`);
  return found;
}

describe("development stage", () => {
  it("starts from the full dependency tree and runs in development mode", () => {
    expect(dockerfile).toMatch(/^FROM deps AS dev$/m);
    expect(stage("dev")).toMatch(/^ENV NODE_ENV=development$/m);
  });
});

describe("build metadata (APP_COMMIT)", () => {
  it.skipIf(!hasDeployWorkflow)("is passed as a build arg by the deploy workflow", () => {
    expect(workflow).toMatch(/APP_COMMIT=\$\{\{\s*github\.sha\s*\}\}/);
  });

  it("is declared in the build stage so prerendered pages carry it", () => {
    const build = stage("build");
    expect(build).toMatch(/^ARG APP_COMMIT/m);
    expect(build).toMatch(/APP_COMMIT=\$\{?APP_COMMIT\}?/);
  });

  it("is declared in the runtime stage so dynamic pages carry it", () => {
    const runtime = stage("runtime");
    expect(runtime).toMatch(/^ARG APP_COMMIT/m);
    expect(runtime).toMatch(/^ENV APP_COMMIT=\$\{APP_COMMIT\}/m);
  });

  it("declares the runtime stamp after the COPY layers so a new SHA cannot bust their cache", () => {
    const runtime = stage("runtime");
    expect(runtime.indexOf("ARG APP_COMMIT")).toBeGreaterThan(runtime.lastIndexOf("\nCOPY "));
  });
});

describe("migrations", () => {
  it("ships the core and extension migration folders the migrate job reads", () => {
    const runtime = stage("runtime");
    expect(runtime).toMatch(/^COPY --from=build \/app\/drizzle \.\/drizzle$/m);
    expect(runtime).toMatch(/^COPY --from=build \/app\/drizzle-extension \.\/drizzle-extension$/m);
    expect(existsSync(new URL("./drizzle-extension", import.meta.url))).toBe(true);
  });
});

describe("runtime dependencies", () => {
  it("takes only node_modules from the prod-deps source, leaving the pnpm store and caches behind", () => {
    expect(dockerfile).toMatch(/^FROM \$\{PROD_DEPS_IMAGE:-prod-deps\} AS prod-deps-src$/m);
    expect(dockerfile).toMatch(/^FROM base AS runtime$/m);
    expect(stage("runtime")).toMatch(
      /^COPY --from=prod-deps-src \/app\/node_modules \.\/node_modules$/m,
    );
  });
});

describe("smoke stage", () => {
  it("boots the runtime image itself, so a file missing from it fails the build", () => {
    expect(dockerfile).toMatch(/^FROM runtime AS smoke$/m);
    expect(stage("smoke")).toMatch(/^RUN .*sh \/smoke\/image-smoke\.sh$/m);
  });

  it("has its own network, so a server on the shared builder cannot hold or answer its ports", () => {
    expect(stage("smoke")).toMatch(/^RUN --network=none sh \/smoke\/image-smoke\.sh$/m);
  });

  it("stops what it started on every way out, because the builder keeps stray processes", () => {
    const script = readFileSync(new URL("./scripts/image-smoke.sh", import.meta.url), "utf8");
    expect(script).toMatch(/^trap stop_all EXIT$/m);
    expect(script.indexOf("trap stop_all EXIT")).toBeLessThan(script.indexOf("initdb -D"));
  });

  it("is not the default target, so nobody ships an image with Postgres in it", () => {
    const targets = [...dockerfile.matchAll(/^FROM (.+) AS (\S+)$/gm)];
    expect(targets.at(-1)?.slice(1)).toEqual(["runtime", "release"]);
    expect(stage("release").trim()).toBe("release");
  });

  it("starts every command the compose files run", () => {
    const script = readFileSync(new URL("./scripts/image-smoke.sh", import.meta.url), "utf8");
    for (const command of [
      "node dist/migrate.mjs",
      "node dist/ws.mjs",
      "node dist/worker.mjs",
      "node_modules/.bin/next start",
    ]) {
      expect(script).toContain(command);
    }
  });
});

describe("one-container start", () => {
  const script = readFileSync(new URL("./scripts/image-smoke.sh", import.meta.url), "utf8");

  it("is booted by the smoke stage on 8080, the port some platforms pick and the WebSocket server's own default", () => {
    expect(script).toMatch(/^export PORT=8080$/m);
    expect(script).toMatch(/^start cloud node dist\/cloud\.mjs$/m);
  });

  it("is checked with an address taken from the platform, not set by hand", () => {
    expect(script).toMatch(/^unset BASE_URL WS_PUBLIC_URL$/m);
    expect(script).toMatch(/^export RENDER_EXTERNAL_URL=/m);
  });

  it("is checked for realtime and for a clean stop", () => {
    expect(script).toContain("ws://127.0.0.1:8080/_ws");
    expect(script).toMatch(/fail "cloud did not stop/);
  });

  it("does not replace the image's default command", () => {
    expect(stage("runtime")).toMatch(/^CMD \["node_modules\/\.bin\/next", "start"\]$/m);
  });
});

describe("files left out of the image", () => {
  const leftOut = readFileSync(new URL("./.dockerignore", import.meta.url), "utf8")
    .split("\n")
    .filter((line) => line.startsWith("**/*."))
    .map((line) => line.slice("**/*".length));
  const isLeftOut = (path: string) => leftOut.some((suffix) => path.endsWith(suffix));

  it("covers tests written in both ts and tsx", () => {
    expect(leftOut).toEqual(expect.arrayContaining([".test.ts", ".test.tsx"]));
  });

  it("are not imported by any file that stays, or the image cannot be type checked", () => {
    const src = new URL("./src/", import.meta.url);
    const importEndings = leftOut.map((suffix) => `${suffix.replace(/\.tsx?$/, "")}"`);
    const importsLeftOut = (source: string) =>
      [...source.matchAll(/from "[^"]+"/g)].some(([specifier]) =>
        importEndings.some((ending) => specifier.endsWith(ending)),
      );
    const broken = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((path) => /\.tsx?$/.test(path) && !isLeftOut(path))
      .filter((path) => importsLeftOut(readFileSync(new URL(path, src), "utf8")));
    expect(broken).toEqual([]);
  });

  it("are checked on every pull request, which runs the unit project only", () => {
    const { unit } = classifyTests(fileURLToPath(new URL(".", import.meta.url)));
    expect(unit).toContain("Dockerfile.test.ts");
  });
});
