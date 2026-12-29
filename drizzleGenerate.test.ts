import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";
import coreConfig from "./drizzle.config";
import extensionConfig from "./drizzle.extension.config";

const root = fileURLToPath(new URL(".", import.meta.url));
const GENERATE_TIMEOUT_MS = 60_000;

let scratch: string;

beforeEach(() => {
  scratch = mkdtempSync(path.join(tmpdir(), "wd-generate-"));
});

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

test.each([
  { side: "core", config: coreConfig },
  { side: "extension", config: extensionConfig },
])(
  "the $side migrations already cover the $side schema",
  ({ config }) => {
    const out = path.join(scratch, "out");
    cpSync(path.join(root, config.out ?? ""), out, { recursive: true });
    const configFile = path.join(scratch, "drizzle.config.json");
    const { schema, dialect } = config;
    writeFileSync(configFile, JSON.stringify({ schema, dialect, out: path.relative(root, out) }));
    const output = execFileSync(
      path.join(root, "node_modules/.bin/drizzle-kit"),
      ["generate", "--config", path.relative(root, configFile)],
      { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    );
    expect(output).toContain("No schema changes");
  },
  GENERATE_TIMEOUT_MS,
);
