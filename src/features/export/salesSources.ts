import { sql } from "drizzle-orm";
import type { VisibilityCtx } from "@/features/permissions/sql";
import { dealRecordVisibility, recordVisibility } from "@/features/search/visibilitySql";
import {
  type ExportSource,
  joinVisibleDeal,
  joinVisibleOrg,
  joinVisiblePerson,
  list,
  ORG_LINK,
  PERSON_LINK,
  utc,
} from "./source";

export function leadsSource(ctx: VisibilityCtx): ExportSource {
  return {
    id: sql`le.id`,
    from: sql`leads le JOIN users u ON u.id = le.owner_id
      ${joinVisiblePerson(ctx, sql`le.person_id`)}
      ${joinVisibleOrg(ctx, sql`le.org_id`)}
      ${joinVisibleDeal(ctx, sql`le.converted_deal_id`)}`,
    where: sql`le.deleted_at IS NULL AND ${recordVisibility(ctx, "le")}`,
    columns: [
      ["ID", sql`le.id`],
      ["Title", sql`le.title`],
      ["Value", sql`le.value`],
      ["Expected close date", sql`le.expected_close_date`],
      ["Owner", sql`u.name`],
      ["Labels", list(sql`le.labels`)],
      ...PERSON_LINK,
      ...ORG_LINK,
      ["Source origin", sql`le.source_origin`],
      ["Source channel", sql`le.source_channel`],
      ["Source channel ID", sql`le.source_channel_id`],
      ["Converted deal ID", sql`d.id`],
      ["Converted deal title", sql`d.title`],
      ["Archived", utc(sql`le.archived_at`)],
      ["Created", utc(sql`le.created_at`)],
      ["Updated", utc(sql`le.updated_at`)],
    ],
    customFields: { target: "lead", values: sql`le.custom_fields` },
  };
}

export function dealsSource(ctx: VisibilityCtx): ExportSource {
  return {
    id: sql`de.id`,
    from: sql`deals de JOIN users u ON u.id = de.owner_id
      JOIN pipelines pl ON pl.id = de.pipeline_id
      LEFT JOIN stages st ON st.id = de.stage_id
      LEFT JOIN lost_reasons lr ON lr.id = de.lost_reason_id
      ${joinVisiblePerson(ctx, sql`de.person_id`)}
      ${joinVisibleOrg(ctx, sql`de.org_id`)}`,
    where: sql`de.deleted_at IS NULL AND pl.is_archived = false
      AND ${dealRecordVisibility(ctx, "de", "pl")}`,
    columns: [
      ["ID", sql`de.id`],
      ["Title", sql`de.title`],
      ["Value", sql`de.value`],
      ["Expected close date", sql`de.expected_close_date`],
      ["Pipeline", sql`pl.name`],
      ["Stage", sql`st.name`],
      ["Status", sql`de.status`],
      ["Won time", utc(sql`de.won_time`)],
      ["Lost time", utc(sql`de.lost_time`)],
      ["Lost reason", sql`lr.name`],
      ["Lost reason comment", sql`de.lost_reason`],
      ["Owner", sql`u.name`],
      ["Labels", list(sql`de.labels`)],
      ...PERSON_LINK,
      ...ORG_LINK,
      ["Source channel", sql`de.source_channel`],
      ["Source channel ID", sql`de.source_channel_id`],
      ["Archived", utc(sql`de.archived_at`)],
      ["Created", utc(sql`de.created_at`)],
      ["Updated", utc(sql`de.updated_at`)],
    ],
    customFields: { target: "deal", values: sql`de.custom_fields` },
  };
}
