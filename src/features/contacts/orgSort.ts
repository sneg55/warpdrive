import { asc, desc, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { organizations } from "@/db/schema";
import { isCustomFieldSortKey } from "@/features/custom-fields/sortKey";
import { customFieldOrderBy, resolveCustomFieldSort } from "@/features/custom-fields/sortSql";
import type { OrgBuiltinSortField, OrgSortField } from "./schemas";

const ORG_SORT_COLUMNS = {
  name: organizations.name,
} satisfies Record<OrgBuiltinSortField, unknown>;

export function orgSortColumn(field: OrgBuiltinSortField) {
  return ORG_SORT_COLUMNS[field];
}

export async function orgOrderBy(
  db: Db,
  sort: { field: OrgSortField; dir: "asc" | "desc" } | undefined,
  signal: AbortSignal,
): Promise<SQL> {
  const dir = sort?.dir ?? "asc";
  const field = sort?.field ?? "name";
  if (isCustomFieldSortKey(field)) {
    const def = await resolveCustomFieldSort(db, "organization", field, signal);
    return customFieldOrderBy(organizations.customFields, def, dir);
  }
  const col = orgSortColumn(field);
  return dir === "desc" ? desc(col) : asc(col);
}
