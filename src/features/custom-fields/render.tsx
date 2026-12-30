import { STRINGS } from "@/constants/strings";
import { formatCurrency } from "@/lib/formatCurrency";
import { formatMediumDate } from "@/lib/formatDate";
import type { CustomFieldDef } from "@/types/customFields";
import { assertNever } from "@/types/result";
import type { CustomFieldRefLabels } from "./refLabelsShared";
import { isCustomFieldValueEmpty } from "./valueEmpty";

export { CustomFieldDetail, CustomFieldFormControl } from "./render.widgets";
export type { CustomFieldDef };
export { isCustomFieldValueEmpty };

const EMPTY = "(empty)";

function labelFor(def: CustomFieldDef, id: string): string {
  return def.options.find((o) => o.id === id)?.label ?? id;
}

export function formatCustomFieldDisplay(
  def: CustomFieldDef,
  value: unknown,
  currency: string,
  refLabels?: CustomFieldRefLabels,
): string {
  if (isCustomFieldValueEmpty(value)) {
    return EMPTY;
  }

  switch (def.type) {
    case "text":
    case "large_text":
    case "autocomplete":
    case "phone":
    case "time":
      return value as string;

    case "date":
      return formatMediumDate(value as string);

    case "numeric":
      return (value as number).toString();

    case "monetary":
      return formatCurrency(value as number, currency, { keepCents: true });

    case "single_option":
      return labelFor(def, value as string);

    case "multi_option":
      return (value as string[]).map((id) => labelFor(def, id)).join(", ");

    case "date_range": {
      const r = value as { start: string; end: string };
      return `${formatMediumDate(r.start)} to ${formatMediumDate(r.end)}`;
    }

    case "time_range": {
      const r = value as { start: string; end: string };
      return `${r.start} to ${r.end}`;
    }

    case "user":
    case "person":
    case "org": {
      const id = value as string;
      if (refLabels === undefined) return id;
      const bucket =
        def.type === "user"
          ? refLabels.user
          : def.type === "person"
            ? refLabels.person
            : refLabels.org;
      return bucket[id] ?? STRINGS.customFields.restrictedRef;
    }

    case "address": {
      const a = value as Record<string, string>;
      return [a.street, a.city, a.region, a.postal, a.country].filter(Boolean).join(", ");
    }

    default:
      return assertNever(def.type);
  }
}
