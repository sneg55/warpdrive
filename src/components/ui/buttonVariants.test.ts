import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buttonVariants } from "./buttonVariants";

it("styles a link the way a button is styled, without a client boundary", () => {
  expect(buttonVariants({ variant: "outline", size: "md" })).toContain("border");
});

it("stays importable from a server component, so it carries no client directive", () => {
  const source = readFileSync(new URL("./buttonVariants.ts", import.meta.url), "utf8");
  expect(source).not.toContain("use client");
  expect(source).not.toContain('from "./Button"');
});

it("is the same definition the Button component uses", () => {
  const button = readFileSync(new URL("./Button.tsx", import.meta.url), "utf8");
  expect(button).toContain('from "./buttonVariants"');
});
