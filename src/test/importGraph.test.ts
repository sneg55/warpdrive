import { describe, expect, it } from "vitest";
import { importChains } from "./importGraph";

const TARGET = "extensions/server/routers.ts";

function chainsFrom(files: Record<string, string>): string[][] {
  const all: Record<string, string> = { [TARGET]: "export const routers = {};", ...files };
  return importChains({
    roots: ["shell/Nav.tsx"],
    read: (rel) => all[rel],
    isTarget: (rel) => rel.startsWith("extensions/server/"),
  });
}

describe("importChains", () => {
  it("follows alias and relative imports through modules without a directive", () => {
    expect(
      chainsFrom({
        "shell/Nav.tsx": 'import { items } from "@/constants/nav";',
        "constants/nav.ts": 'import { routers } from "../extensions/server/routers";',
      }),
    ).toEqual([["shell/Nav.tsx", "constants/nav.ts", TARGET]]);
  });

  it.each([
    ["a re-export", 'export { routers } from "@/extensions/server/routers";'],
    ["a side-effect import", 'import "@/extensions/server/routers";'],
    ["a dynamic import", 'const load = () => import("@/extensions/server/routers");'],
    ["an inline type import", 'import { type R } from "@/extensions/server/routers";'],
  ])("counts %s", (_name, source) => {
    expect(chainsFrom({ "shell/Nav.tsx": source })).toEqual([["shell/Nav.tsx", TARGET]]);
  });

  it.each([
    ["a type-only import", 'import type { R } from "@/extensions/server/routers";'],
    ["a type-only re-export", 'export type { R } from "@/extensions/server/routers";'],
    ["a package import", 'import { useState } from "react";'],
  ])("ignores %s", (_name, source) => {
    expect(chainsFrom({ "shell/Nav.tsx": source })).toEqual([]);
  });

  it("stops at a server action, which the browser only calls by reference", () => {
    expect(
      chainsFrom({
        "shell/Nav.tsx": 'import { save } from "./actions";',
        "shell/actions.ts": '"use server";\nimport { routers } from "@/extensions/server/routers";',
      }),
    ).toEqual([]);
  });

  it("resolves an index file and survives an import cycle", () => {
    expect(
      chainsFrom({
        "shell/Nav.tsx": 'import { a } from "@/schema";',
        "schema/index.ts": 'import { b } from "./b";',
        "schema/b.ts":
          'import { a } from "./index";\nimport { routers } from "@/extensions/server/routers";',
      }),
    ).toEqual([["shell/Nav.tsx", "schema/index.ts", "schema/b.ts", TARGET]]);
  });
});
