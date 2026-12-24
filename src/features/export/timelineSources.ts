import { sql } from "drizzle-orm";
import type { VisibilityCtx } from "@/features/permissions/sql";
import { activityVisibilitySql } from "@/features/search/activityVisibilitySql";
import {
  DEAL_LINK,
  type ExportColumn,
  type ExportSource,
  joinVisibleDeal,
  joinVisibleLead,
  joinVisibleOrg,
  joinVisiblePerson,
  LEAD_LINK,
  ORG_LINK,
  PERSON_LINK,
  utc,
} from "./source";

const PARENT_LINKS: readonly ExportColumn[] = [
  ...DEAL_LINK,
  ...LEAD_LINK,
  ...PERSON_LINK,
  ...ORG_LINK,
];

export function activitiesSource(ctx: VisibilityCtx): ExportSource {
  return {
    id: sql`a.id`,
    from: sql`activities a
      JOIN activity_types ty ON ty.id = a.type_id
      JOIN users u ON u.id = a.assignee_id
      ${joinVisibleDeal(ctx, sql`a.deal_id`)}
      ${joinVisibleLead(ctx, sql`a.lead_id`)}
      ${joinVisiblePerson(ctx, sql`a.person_id`)}
      ${joinVisibleOrg(ctx, sql`a.org_id`)}`,
    where: sql`a.deleted_at IS NULL AND ${activityVisibilitySql(ctx)}`,
    columns: [
      ["ID", sql`a.id`],
      ["Subject", sql`a.subject`],
      ["Type", sql`ty.name`],
      ["Due date", utc(sql`a.due_at`)],
      ["All day", sql`a.all_day`],
      ["End date", utc(sql`a.end_at`)],
      ["Duration (minutes)", sql`a.duration_minutes`],
      ["Priority", sql`a.priority`],
      ["Done", sql`a.done`],
      ["Done time", utc(sql`a.done_at`)],
      ["Assigned to", sql`u.name`],
      ["Location", sql`a.location`],
      ["Video call URL", sql`a.video_call_url`],
      ["Note", sql`a.note`],
      ...PARENT_LINKS,
      ["Created", utc(sql`a.created_at`)],
      ["Updated", utc(sql`a.updated_at`)],
    ],
    customFields: { target: "activity", values: sql`a.custom_fields` },
  };
}

export function notesSource(ctx: VisibilityCtx): ExportSource {
  const parentOf = (type: string) => sql`CASE WHEN n.entity_type = ${type} THEN n.entity_id END`;
  return {
    id: sql`n.id`,
    from: sql`notes n JOIN users u ON u.id = n.author_id
      ${joinVisibleDeal(ctx, parentOf("deal"))}
      ${joinVisibleLead(ctx, parentOf("lead"))}
      ${joinVisiblePerson(ctx, parentOf("person"))}
      ${joinVisibleOrg(ctx, parentOf("organization"))}`,
    where: sql`n.deleted_at IS NULL AND num_nonnulls(d.id, l.id, pe.id, o.id) > 0`,
    columns: [
      ["ID", sql`n.id`],
      ["Note", sql`n.body`],
      ["Pinned", sql`n.pinned`],
      ["Author", sql`u.name`],
      ...PARENT_LINKS,
      ["Created", utc(sql`n.created_at`)],
      ["Updated", utc(sql`n.updated_at`)],
    ],
    customFields: null,
  };
}
