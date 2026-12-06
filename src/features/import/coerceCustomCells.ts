import type { CustomFieldType } from "@/constants/customFieldTypes";
import type { CustomFieldDef } from "@/types/customFields";
import { parseImportDate } from "./parseImportDate";

export const MULTI_OPTION_SEPARATOR = ",";

export function splitMultiOptionCell(cell: string): string[] {
  return [
    ...new Set(
      cell
        .split(MULTI_OPTION_SEPARATOR)
        .map((part) => part.trim())
        .filter((part) => part !== ""),
    ),
  ];
}

function optionIdFor(def: CustomFieldDef, label: string): string {
  const wanted = label.trim();
  const active = def.options.filter((o) => o.archived !== true);
  const exact = active.find((o) => o.label.trim() === wanted);
  if (exact !== undefined) return exact.id;
  const folded = active.filter((o) => o.label.trim().toLowerCase() === wanted.toLowerCase());
  const only = folded.length === 1 ? folded[0] : undefined;
  return only === undefined ? label : only.id;
}

const ISO_DATE_LENGTH = "YYYY-MM-DD".length;

const NUMBER_TYPES: ReadonlySet<CustomFieldType> = new Set(["numeric", "monetary"]);

function coerceCell(def: CustomFieldDef, cell: string): unknown {
  if (NUMBER_TYPES.has(def.type)) {
    const n = Number(cell.trim());
    return cell.trim() !== "" && Number.isFinite(n) ? n : cell;
  }
  if (def.type === "date") return parseImportDate(cell)?.slice(0, ISO_DATE_LENGTH) ?? cell;
  if (def.type === "single_option") return optionIdFor(def, cell);
  if (def.type === "multi_option") {
    return [...new Set(splitMultiOptionCell(cell).map((label) => optionIdFor(def, label)))];
  }
  return cell;
}

export function coerceCustomCells(values: unknown, defs: readonly CustomFieldDef[]): unknown {
  if (values === null || typeof values !== "object" || Array.isArray(values)) return values;
  const byKey = new Map(defs.map((d) => [d.key, d]));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    const def = byKey.get(key);
    out[key] = def !== undefined && typeof value === "string" ? coerceCell(def, value) : value;
  }
  return out;
}
