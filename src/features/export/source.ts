import { type SQL, sql } from "drizzle-orm";
import type { CustomFieldTarget } from "@/constants/customFieldTypes";
import type { VisibilityCtx } from "@/features/permissions/sql";
import { dealRecordVisibility, recordVisibility } from "@/features/search/visibilitySql";

export type ExportColumn = readonly [header: string, value: SQL];

export interface ExportSource {
  id: SQL;
  from: SQL;
  where: SQL;
  columns: readonly ExportColumn[];
  customFields: { target: CustomFieldTarget; values: SQL } | null;
}

export function utc(column: SQL): SQL {
  return sql`to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
}

export function list(column: SQL): SQL {
  return sql`array_to_string(${column}, ', ')`;
}

export function joinVisibleOrg(ctx: VisibilityCtx, id: SQL): SQL {
  return sql`LEFT JOIN organizations o
    ON o.id = ${id} AND o.deleted_at IS NULL AND ${recordVisibility(ctx, "o")}`;
}

export function joinVisiblePerson(ctx: VisibilityCtx, id: SQL): SQL {
  return sql`LEFT JOIN persons pe
    ON pe.id = ${id} AND pe.deleted_at IS NULL AND ${recordVisibility(ctx, "pe")}`;
}

export function joinVisibleLead(ctx: VisibilityCtx, id: SQL): SQL {
  return sql`LEFT JOIN leads l
    ON l.id = ${id} AND l.deleted_at IS NULL AND ${recordVisibility(ctx, "l")}`;
}

export function joinVisibleDeal(ctx: VisibilityCtx, id: SQL): SQL {
  return sql`LEFT JOIN (deals d JOIN pipelines p ON p.id = d.pipeline_id AND p.is_archived = false)
    ON d.id = ${id} AND d.deleted_at IS NULL AND ${dealRecordVisibility(ctx, "d", "p")}`;
}

export const ORG_LINK: readonly ExportColumn[] = [
  ["Organization ID", sql`o.id`],
  ["Organization name", sql`o.name`],
];

export const PERSON_LINK: readonly ExportColumn[] = [
  ["Person ID", sql`pe.id`],
  ["Person name", sql`pe.name`],
];

export const LEAD_LINK: readonly ExportColumn[] = [
  ["Lead ID", sql`l.id`],
  ["Lead title", sql`l.title`],
];

export const DEAL_LINK: readonly ExportColumn[] = [
  ["Deal ID", sql`d.id`],
  ["Deal title", sql`d.title`],
];
