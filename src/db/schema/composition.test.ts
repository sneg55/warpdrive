import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import * as core from "./core";
import * as extension from "./extension";
import * as schema from "./index";

test("the app schema is exactly the core exports plus the extension exports", () => {
  expect(Object.keys(schema).sort()).toEqual(
    [...Object.keys(core), ...Object.keys(extension)].sort(),
  );
});

test("the app schema lists its table files itself, because a production build breaks on a nested barrel", () => {
  const index = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
  expect(index).not.toContain('"./core"');
});
