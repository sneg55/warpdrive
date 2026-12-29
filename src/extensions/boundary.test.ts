import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { importChains } from "@/test/importGraph";
import { extensionRouters } from "./server/routers";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const CLIENT_DIRECTIVE = /^\s*["']use client["']/;

const SOURCES = new Map(
  readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter((rel) => /\.tsx?$/.test(rel) && !rel.includes(".test."))
    .map((rel) => [rel.split(path.sep).join("/"), readFileSync(path.join(SRC, rel), "utf8")]),
);

describe("extension modules", () => {
  it("keep server extensions out of everything the browser loads", () => {
    const roots = [...SOURCES.keys()].filter(
      (rel) =>
        /^extensions\/(?:client|shared)\//.test(rel) ||
        CLIENT_DIRECTIVE.test(SOURCES.get(rel) ?? ""),
    );
    expect(roots).toContain("components/shell/LeftNav.tsx");
    expect(roots).toContain("extensions/shared/errorIds.ts");
    const chains = importChains({
      roots,
      read: (rel) => SOURCES.get(rel),
      isTarget: (rel) => rel.startsWith("extensions/server/"),
    });
    expect(chains.map((chain) => chain.join(" > "))).toEqual([]);
  });

  it("name no router that core already has, because core wins", () => {
    const root = readFileSync(path.join(SRC, "server/trpc/root.ts"), "utf8");
    const coreNames = [...root.matchAll(/^ {2}(\w+): \w+Router,$/gm)].map((match) => match[1]);
    expect(coreNames).toContain("deal");
    expect(coreNames.filter((name) => name !== undefined && name in extensionRouters)).toEqual([]);
  });
});
