export const EXPORT_ENTITIES = [
  "organizations",
  "people",
  "leads",
  "deals",
  "activities",
  "notes",
] as const;

export type ExportEntity = (typeof EXPORT_ENTITIES)[number];
