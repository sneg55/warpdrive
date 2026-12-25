import { type SQL, sql } from "drizzle-orm";
import { EMAIL_LABELS, PHONE_LABELS } from "@/constants/contactPointLabels";
import type { VisibilityCtx } from "@/features/permissions/sql";
import { recordVisibility } from "@/features/search/visibilitySql";
import {
  type ExportColumn,
  type ExportSource,
  joinVisibleOrg,
  list,
  ORG_LINK,
  utc,
} from "./source";

const ADDRESS_PARTS = [
  ["house number", "houseNumber"],
  ["street", "street"],
  ["city", "city"],
  ["state / region", "region"],
  ["postal code", "postal"],
  ["country", "country"],
  ["latitude", "lat"],
  ["longitude", "lng"],
] as const;

const OTHER_LABEL = "Other";

function contactPoints(kind: string, points: SQL, labels: readonly string[]): ExportColumn[] {
  const known = labels.filter((label) => label !== OTHER_LABEL).map((label) => label.toLowerCase());
  const knownList = sql.join(
    known.map((label) => sql`${label}`),
    sql`, `,
  );
  return labels.map((label): ExportColumn => {
    const matches =
      label === OTHER_LABEL
        ? sql`coalesce(lower(point->>'label'), '') NOT IN (${knownList})`
        : sql`lower(point->>'label') = ${label.toLowerCase()}`;
    return [
      `${kind}: ${label}`,
      sql`(SELECT string_agg(point->>'value', ', ')
        FROM jsonb_array_elements(${points}) point WHERE ${matches})`,
    ];
  });
}

export function organizationsSource(ctx: VisibilityCtx): ExportSource {
  return {
    id: sql`org.id`,
    from: sql`organizations org JOIN users u ON u.id = org.owner_id`,
    where: sql`org.deleted_at IS NULL AND ${recordVisibility(ctx, "org")}`,
    columns: [
      ["ID", sql`org.id`],
      ["Name", sql`org.name`],
      ["Website / domain", sql`org.domain`],
      ["Industry", sql`org.industry`],
      ["Employee count", sql`org.employee_count`],
      ["Annual revenue", sql`org.annual_revenue`],
      ["LinkedIn URL", sql`org.linkedin_url`],
      ...ADDRESS_PARTS.map(
        ([label, key]): ExportColumn => [`Address: ${label}`, sql`org.address->>${key}`],
      ),
      ["Owner", sql`u.name`],
      ["Labels", list(sql`org.labels`)],
      ["Created", utc(sql`org.created_at`)],
      ["Updated", utc(sql`org.updated_at`)],
    ],
    customFields: { target: "organization", values: sql`org.custom_fields` },
  };
}

export function peopleSource(ctx: VisibilityCtx): ExportSource {
  return {
    id: sql`per.id`,
    from: sql`persons per JOIN users u ON u.id = per.owner_id
      ${joinVisibleOrg(ctx, sql`per.org_id`)}`,
    where: sql`per.deleted_at IS NULL AND ${recordVisibility(ctx, "per")}`,
    columns: [
      ["ID", sql`per.id`],
      ["Name", sql`per.name`],
      ["First name", sql`per.first_name`],
      ["Last name", sql`per.last_name`],
      ["Primary email", sql`per.primary_email`],
      ...contactPoints("Email", sql`per.emails`, EMAIL_LABELS),
      ...contactPoints("Phone", sql`per.phones`, PHONE_LABELS),
      ...ORG_LINK,
      ["Owner", sql`u.name`],
      ["Labels", list(sql`per.labels`)],
      ["Created", utc(sql`per.created_at`)],
      ["Updated", utc(sql`per.updated_at`)],
    ],
    customFields: { target: "person", values: sql`per.custom_fields` },
  };
}
