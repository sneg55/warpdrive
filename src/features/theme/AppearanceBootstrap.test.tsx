import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => [] as (() => React.ReactNode)[]);

vi.mock("next/navigation", () => ({
  useServerInsertedHTML: (callback: () => React.ReactNode) => {
    captured.push(callback);
  },
}));

import { AppearanceBootstrap } from "./AppearanceBootstrap";
import { appearanceScript } from "./appearance";

beforeEach(() => {
  captured.length = 0;
});

it("renders nothing itself, so React never owns the script element", () => {
  expect(renderToStaticMarkup(<AppearanceBootstrap script="x" />)).toBe("");
});

it("spills the script it is given into the server HTML instead", () => {
  renderToStaticMarkup(<AppearanceBootstrap script="window.__probe=1;" />);
  expect(captured).toHaveLength(1);
  const html = renderToStaticMarkup(captured[0]?.());
  expect(html).toContain("<script");
  expect(html).toContain("window.__probe=1;");
});

it("spills it inline, with no src, so the browser runs it before paint", () => {
  renderToStaticMarkup(<AppearanceBootstrap script={appearanceScript()} />);
  const html = renderToStaticMarkup(captured[0]?.());
  expect(html).not.toMatch(/<script[^>]*\bsrc=/);
});

it("the root layout renders no inline script element of its own", () => {
  const source = readFileSync(new URL("../../app/layout.tsx", import.meta.url), "utf8");
  expect(source).not.toMatch(/<script/);
  expect(source).toContain("AppearanceBootstrap");
});

it("the app layout renders no inline script element of its own", () => {
  const source = readFileSync(new URL("../../app/(app)/layout.tsx", import.meta.url), "utf8");
  expect(source).not.toMatch(/<script/);
  expect(source).toContain("AppearanceBootstrap");
});
