import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(process.cwd(), "src");
const ALLOWED = new Set(["features/permissions/denial.ts"]);
const PRODUCER_FORMS = [
  /new AppError\(\s*ERROR_IDS\.PERM_DENIED\b/,
  /new AppError\(\s*"E_PERM_001"/,
  /\bid:\s*ERROR_IDS\.PERM_DENIED\b/,
  /\bid:\s*"E_PERM_001"/,
  /\bmessage:\s*ERROR_IDS\.PERM_DENIED\b/,
  /\bmessage:\s*"E_PERM_001"/,
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) return [];
    return [path];
  });
}

describe("permission denials", () => {
  it("are only produced through the denial helpers, so every one carries its reason", () => {
    const offenders = sourceFiles(ROOT)
      .map((path) => relative(ROOT, path))
      .filter((rel) => !ALLOWED.has(rel))
      .filter((rel) => {
        const text = readFileSync(join(ROOT, rel), "utf8");
        return PRODUCER_FORMS.some((form) => form.test(text));
      });
    expect(offenders).toEqual([]);
  });
});
