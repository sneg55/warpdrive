import type { ExportEntity } from "./exportEntities";

const ENTITY_LABELS: Record<ExportEntity, string> = {
  organizations: "Organizations",
  people: "People",
  leads: "Leads",
  deals: "Deals",
  activities: "Activities",
  notes: "Notes",
};

export const EXPORT_STRINGS = {
  title: "Export data",
  subtitle:
    "Download your records as CSV files. Each file holds every record you can see, with its custom fields. Activities are the ones your Activities list can show. Deals in archived pipelines are left out.",
  requiresExport: "You do not have permission to export data.",
  entities: ENTITY_LABELS,
  download: "Download CSV",
  downloadLabel: (entity: string) => `Download ${entity} as CSV`,
} as const;
