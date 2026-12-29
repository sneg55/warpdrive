import type { Organization, Person } from "@/db/schema";
import { isCustomFieldValueEmpty } from "@/features/custom-fields/valueEmpty";
import type { PermSetUser } from "@/features/permissions/effective";
import { assertReferenceVisible, visibilitySessionOf } from "@/features/permissions/referenceCheck";
import type { Tx } from "./mergeHelpers";
import { combineLabels } from "./mergeLabels";

type Details = Record<string, unknown>;

function isBlank(value: unknown): boolean {
  if (isCustomFieldValueEmpty(value)) return true;
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every(isCustomFieldValueEmpty)
  );
}

export function fillBlanks<T extends Details>(kept: T, merged: T): T {
  const filled = Object.entries(merged).filter(
    ([key, value]) => isBlank(kept[key]) && !isBlank(value),
  );
  return { ...kept, ...Object.fromEntries(filled) };
}

function withoutReferencesTo(ids: string[], values: Details): Details {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => typeof value !== "string" || !ids.includes(value)),
  );
}

type SharedRecord = { id: string; customFields: unknown; labels: string[] };

export function sharedDetails(kept: SharedRecord, merged: SharedRecord) {
  const offered = withoutReferencesTo([kept.id, merged.id], merged.customFields as Details);
  return {
    customFields: fillBlanks(kept.customFields as Details, offered),
    labels: combineLabels(kept.labels, merged.labels),
  };
}

function firmographics(org: Organization) {
  const { address, domain, industry, employeeCount, annualRevenue, linkedinUrl } = org;
  return { address, domain, industry, employeeCount, annualRevenue, linkedinUrl };
}

export function orgDetailsAfterMerge(kept: Organization, merged: Organization) {
  return {
    ...fillBlanks(firmographics(kept), firmographics(merged)),
    ...sharedDetails(kept, merged),
  };
}

export async function contactIdAfterMerge(
  tx: Tx,
  actor: PermSetUser,
  kind: "person" | "organization",
  ids: { kept: string | null; merged: string | null },
  signal: AbortSignal,
): Promise<string | null> {
  if (ids.kept !== null || ids.merged === null) return ids.kept;
  const reference = { kind, id: ids.merged };
  const visible = await assertReferenceVisible(tx, visibilitySessionOf(actor), reference, signal);
  return visible.ok ? ids.merged : null;
}

export async function personDetailsAfterMerge(
  tx: Tx,
  actor: PermSetUser,
  kept: Person,
  merged: Person,
  signal: AbortSignal,
) {
  const orgIds = { kept: kept.orgId, merged: merged.orgId };
  return {
    orgId: await contactIdAfterMerge(tx, actor, "organization", orgIds, signal),
    ...sharedDetails(kept, merged),
  };
}
