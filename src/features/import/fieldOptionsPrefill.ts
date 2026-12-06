import type { CustomFieldType } from "@/constants/customFieldTypes";
import { splitMultiOptionCell } from "./coerceCustomCells";

export function prefillOptionLabels(
  columnValues: readonly string[],
  type: CustomFieldType,
  limit: number,
): string[] {
  const parts =
    type === "multi_option"
      ? columnValues.flatMap(splitMultiOptionCell)
      : type === "single_option"
        ? columnValues.map((v) => v.trim())
        : [];
  return [...new Set(parts.filter((p) => p !== ""))].slice(0, limit);
}
