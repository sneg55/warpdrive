import type { CustomFieldType } from "./customFieldTypes";

export const CREATE_FIELD_OPTION_LIMIT = 100;

export const CREATE_FIELD_TYPES = [
  "text",
  "large_text",
  "numeric",
  "monetary",
  "date",
  "phone",
  "single_option",
  "multi_option",
] as const satisfies readonly CustomFieldType[];

export const CREATE_FIELD_OPTION_TYPES: ReadonlySet<CustomFieldType> = new Set([
  "single_option",
  "multi_option",
]);
