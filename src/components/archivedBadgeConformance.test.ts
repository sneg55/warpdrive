import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC_DIR = fileURLToPath(new URL("../", import.meta.url));
const LABEL_HOME = "constants/archivedLabel.ts";
const COLUMN_NAMES = [
  "features/export/salesSources.ts",
  "features/import/pipedriveImportFields.ts",
];
const LABEL_READERS = [
  LABEL_HOME,
  "components/ArchivedBadge.tsx",
  "app/(app)/contacts/LinkedLeadRow.tsx",
];
const HAND_DRAWN = /(["'`])Archived\1|>\s*Archived\s*</;

function productionSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory()) return productionSources(`${path}/`);
    const isSource = /\.tsx?$/.test(entry.name) && !/\.test[.-]/.test(entry.name);
    return isSource ? [path] : [];
  });
}

function filesMatching(pattern: RegExp): string[] {
  return productionSources(SRC_DIR)
    .filter((path) => pattern.test(readFileSync(path, "utf8")))
    .map((path) => path.replace(SRC_DIR, ""))
    .sort();
}

describe("archived label conformance", () => {
  it("writes the word only once, apart from export and import column names", () => {
    expect(filesMatching(HAND_DRAWN)).toEqual([LABEL_HOME, ...COLUMN_NAMES].sort());
  });

  it("draws the label only through ArchivedBadge", () => {
    expect(filesMatching(/\bARCHIVED_LABEL\b/)).toEqual([...LABEL_READERS].sort());
  });

  it.each([
    ["inline JSX text", '<span className="x">Archived</span>'],
    ["JSX text on its own line", "<Badge>\n  Archived\n</Badge>"],
    ["a string constant", 'optionArchived: "Archived",'],
  ])("catches %s", (_shape, source) => {
    expect(source).toMatch(HAND_DRAWN);
  });
});
