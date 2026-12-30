import { describe, expect, it } from "vitest";
import { sourceFilesMatching } from "@/test/productionSources";

const CHIP = "features/labels/LabelChip.tsx";
const MAIL_LABEL_CHIPS = "features/email/ThreadLabelChips.tsx";
const COLOR_CLASS_READERS = [
  "app/(app)/settings/company/labels/LabelRow.tsx",
  "constants/labelColors.ts",
  "features/deal-workspace/sidebar/ContactPointLabelBadge.tsx",
  "features/email/mailLabelResolve.ts",
  "features/labels/resolveLabels.ts",
];

describe("label chip conformance", () => {
  it("draws resolved label classes only in LabelChip, apart from mail labels", () => {
    const readers = sourceFilesMatching(/\b(chip|label)\.classes\b/);
    expect(readers.filter((path) => path !== MAIL_LABEL_CHIPS && path !== CHIP)).toEqual([]);
  });

  it("reads the label colour classes only where colours are resolved", () => {
    const readers = sourceFilesMatching(/\bLABEL_COLOR_CLASSES\b/);
    expect(readers.filter((path) => !COLOR_CLASS_READERS.includes(path))).toEqual([]);
  });

  it("paints no label with an inline background colour", () => {
    expect(sourceFilesMatching(/backgroundColor: (chip|label)\.color/)).toEqual([]);
  });
});
