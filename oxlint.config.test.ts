import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const OXLINT = join(ROOT, "node_modules/.bin/oxlint");

const VIOLATIONS: Record<string, string> = {
  "await-thenable": "export async function f(): Promise<number> { return await 1; }\n",
  "no-array-delete": "const a = [1, 2];\ndelete a[0];\nexport { a };\n",
  "no-base-to-string": "const o = { a: 1 };\nexport const s = String(o);\n",
  "no-duplicate-type-constituents": "export type T = string | string;\n",
  "no-floating-promises":
    "async function load(): Promise<number> {\n  await Promise.resolve();\n  return 1;\n}\nexport function run(): void {\n  load();\n}\n",
  "no-for-in-array": "export function f(): void {\n  for (const i in [1, 2]) console.warn(i);\n}\n",
  "no-implied-eval": 'setTimeout("console.warn(1)", 1);\n',
  "no-misused-promises":
    "export function f(): number {\n  if (Promise.resolve(1)) return 1;\n  return 2;\n}\n",
  "no-redundant-type-constituents": "export type T = string | unknown;\n",
  "no-unnecessary-type-assertion": "const x: number = 1;\nexport const y = x as number;\n",
  "no-unsafe-argument":
    "declare const a: any;\nfunction g(n: number): number {\n  return n;\n}\nexport const r = g(a);\n",
  "no-unsafe-assignment": "declare const a: any;\nexport const b: number = a;\n",
  "no-unsafe-call": "declare const a: any;\nexport function c(): void {\n  a();\n}\n",
  "no-unsafe-enum-comparison":
    "enum E {\n  A = 0,\n}\ndeclare const e: E;\nexport const z = e === 0;\n",
  "no-unsafe-member-access": "declare const a: any;\nexport function m(): void {\n  a.b;\n}\n",
  "no-unsafe-return": "declare const a: any;\nexport function r() {\n  return a;\n}\n",
  "no-unsafe-unary-minus": "declare const s: string;\nexport const n = -s;\n",
  "only-throw-error": 'export function t(): never {\n  throw "x";\n}\n',
  "prefer-promise-reject-errors": 'export const p = Promise.reject("x");\n',
  "require-await": "export async function f(): Promise<number> {\n  return 1;\n}\n",
  "restrict-plus-operands": 'declare const r: { a: number };\nexport const s = "a" + r;\n',
  "restrict-template-expressions": `declare const o: object;\nexport const s = \`\${o}\`;\n`,
  "unbound-method":
    "class C {\n  m(): number {\n    return 1;\n  }\n}\nconst c = new C();\nexport const f = c.m;\n",
  "strict-boolean-expressions": "declare const n: number | null;\nexport const b = n ? 1 : 2;\n",
  "switch-exhaustiveness-check":
    'declare const k: "a" | "b";\nexport function f(): number {\n  switch (k) {\n    case "a":\n      return 1;\n  }\n  return 2;\n}\n',
  "no-unnecessary-condition": 'export function f(s: string): string {\n  return s ?? "x";\n}\n',
};

const UNSAFE_IN_TEST = "declare const a: any;\nexport const b: number = a;\n";

interface OxlintDiagnostic {
  code: string;
  filename: string;
}

let probeDir = "";
let diagnostics: OxlintDiagnostic[] = [];

function rulesFiredIn(file: string): string[] {
  return diagnostics
    .filter((d) => d.filename.endsWith(file))
    .map((d) => d.code.replace(/^typescript\((.*)\)$/, "$1"));
}

beforeAll(() => {
  probeDir = mkdtempSync(join(tmpdir(), "oxlint-probe-"));
  copyFileSync(join(ROOT, ".oxlintrc.json"), join(probeDir, ".oxlintrc.json"));
  copyFileSync(join(ROOT, "tsconfig.json"), join(probeDir, "tsconfig.json"));
  const sources = join(probeDir, "src/features/probe");
  mkdirSync(sources, { recursive: true });
  for (const [rule, source] of Object.entries(VIOLATIONS)) {
    writeFileSync(join(sources, `${rule}.ts`), source);
  }
  writeFileSync(join(sources, "unsafe.test.ts"), UNSAFE_IN_TEST);
  const { PATH: callerPath } = process.env;
  let stdout = "";
  try {
    stdout = execFileSync(OXLINT, ["--type-aware", "--format", "json", "."], {
      cwd: probeDir,
      encoding: "utf8",
      env: { ...process.env, PATH: `${dirname(OXLINT)}${delimiter}${callerPath ?? ""}` },
    });
  } catch (error) {
    stdout = (error as { stdout: string }).stdout;
  }
  diagnostics = (JSON.parse(stdout) as { diagnostics: OxlintDiagnostic[] }).diagnostics;
}, 120_000);

afterAll(() => {
  if (probeDir !== "") rmSync(probeDir, { recursive: true, force: true });
});

function typeAwareRulesEnabledByEslintBefore(): string[] {
  const recommended = tseslint.configs.recommendedTypeChecked
    .flatMap((c) => Object.entries(c.rules ?? {}))
    .filter(([, level]) => level !== "off")
    .map(([name]) => name);
  const plugin = tseslint.plugin as unknown as {
    rules: Record<string, { meta: { docs?: { requiresTypeChecking?: boolean } } }>;
  };
  return [
    ...new Set(
      [
        ...recommended,
        "@typescript-eslint/strict-boolean-expressions",
        "@typescript-eslint/switch-exhaustiveness-check",
        "@typescript-eslint/no-unnecessary-condition",
      ]
        .filter((name) => name.startsWith("@typescript-eslint/"))
        .map((name) => name.slice("@typescript-eslint/".length))
        .filter((rule) => plugin.rules[rule]?.meta.docs?.requiresTypeChecking === true),
    ),
  ].sort();
}

describe("oxlint owns the type-aware rules", () => {
  test("every type-aware rule ESLint used to run is an error in .oxlintrc.json", () => {
    const config = JSON.parse(readFileSync(join(ROOT, ".oxlintrc.json"), "utf8")) as {
      rules: Record<string, string>;
    };
    const missing = typeAwareRulesEnabledByEslintBefore().filter(
      (rule) => config.rules[`typescript/${rule}`] !== "error",
    );
    expect(missing).toEqual([]);
  });

  test("a seeded violation exists for every moved rule", () => {
    expect(Object.keys(VIOLATIONS).sort()).toEqual(typeAwareRulesEnabledByEslintBefore());
  });

  test.each(Object.keys(VIOLATIONS))("reports %s on its seeded violation", (rule) => {
    expect(rulesFiredIn(`/${rule}.ts`)).toContain(rule);
  });

  test("does not report no-unsafe-* in test files", () => {
    expect(rulesFiredIn("/unsafe.test.ts").filter((r) => r.startsWith("no-unsafe-"))).toEqual([]);
  });
});

describe("eslint runs without type information", () => {
  const eslint = new ESLint();

  test("enables no rule that needs type information", async () => {
    const config = (await eslint.calculateConfigForFile("src/features/demo/a.ts")) as {
      rules: Record<string, [number, ...unknown[]] | number>;
    };
    const plugin = tseslint.plugin as unknown as {
      rules: Record<string, { meta: { docs?: { requiresTypeChecking?: boolean } } }>;
    };
    const typed = Object.entries(config.rules)
      .filter(([, entry]) => (Array.isArray(entry) ? entry[0] : entry) !== 0)
      .map(([name]) => name)
      .filter((name) => name.startsWith("@typescript-eslint/"))
      .filter(
        (name) =>
          plugin.rules[name.slice("@typescript-eslint/".length)]?.meta.docs
            ?.requiresTypeChecking === true,
      );
    expect(typed).toEqual([]);
  });

  test("does not build a TypeScript program", async () => {
    const config = (await eslint.calculateConfigForFile("src/features/demo/a.ts")) as {
      languageOptions: { parserOptions?: Record<string, unknown> };
    };
    expect(config.languageOptions.parserOptions?.projectService).toBeUndefined();
    expect(config.languageOptions.parserOptions?.project).toBeUndefined();
  });

  test("fails on an eslint-disable for a rule only oxlint runs", async () => {
    const results = await eslint.lintText(
      "// eslint-disable-next-line @typescript-eslint/no-floating-promises\nexport const a = 1;\n",
      { filePath: "src/features/demo/stale-disable.ts" },
    );
    const unused = results[0]!.messages.filter((m) =>
      m.message.includes("Unused eslint-disable directive"),
    );
    expect(unused.map((m) => m.severity)).toEqual([2]);
  });
});
