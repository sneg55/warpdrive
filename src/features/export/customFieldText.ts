import type { CustomFieldRefLabels } from "@/features/custom-fields/refLabelsShared";
import { formatCustomFieldDisplay, isCustomFieldValueEmpty } from "@/features/custom-fields/render";
import type { CustomFieldDef } from "@/types/customFields";

const NO_CURRENCY = "";

export function customFieldText(
  def: CustomFieldDef,
  value: unknown,
  refs: CustomFieldRefLabels,
): string {
  if (isCustomFieldValueEmpty(value)) return "";
  if (def.type === "monetary" || def.type === "date") return String(value);
  if (def.type === "date_range") {
    const range = value as { start: string; end: string };
    return `${range.start} to ${range.end}`;
  }
  return formatCustomFieldDisplay(def, value, NO_CURRENCY, refs);
}
