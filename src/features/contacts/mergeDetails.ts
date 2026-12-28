import type { Organization, Person } from "@/db/schema";
import { isCustomFieldValueEmpty } from "@/features/custom-fields/valueEmpty";
import type { PermSetUser } from "@/features/permissions/effective";
import { assertReferenceVisible, visibilitySessionOf } from "@/features/permissions/referenceCheck";
import type { Tx } from "./mergeHelpers";

type Details = Record<string, unknown>;

function isBlank(value: unknown): boolean {
  if (isCustomFieldValueEmpty(value)) return true;
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every(isCustomFieldValueEmpty)
  );
}

function fillBlanks<T extends Details>(kept: T, merged: T): T {
  const filled = Object.entries(merged).filter(
    ([key, value]) => isBlank(kept[key]) && !isBlank(value),
  );
  return { ...kept, ...Object.fromEntries(filled) };
}

function combineLabels(kept: string[], merged: string[]): string[] {
  const names = new Set(kept.map((name) => name.toLowerCase()));
  return [...kept, ...merged.filter((name) => !names.has(name.toLowerCase()))];
}

function sharedDetails(kept: Person | Organization, merged: Person | Organization) {
  return {
    customFields: fillBlanks(kept.customFields as Details, merged.customFields as Details),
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

async function orgIdAfterMerge(
  tx: Tx,
  actor: PermSetUser,
  kept: Person,
  merged: Person,
  signal: AbortSignal,
): Promise<string | null> {
  if (kept.orgId !== null || merged.orgId === null) return kept.orgId;
  const reference = { kind: "organization", id: merged.orgId } as const;
  const visible = await assertReferenceVisible(tx, visibilitySessionOf(actor), reference, signal);
  return visible.ok ? merged.orgId : null;
}

export async function personDetailsAfterMerge(
  tx: Tx,
  actor: PermSetUser,
  kept: Person,
  merged: Person,
  signal: AbortSignal,
) {
  return {
    orgId: await orgIdAfterMerge(tx, actor, kept, merged, signal),
    ...sharedDetails(kept, merged),
  };
}
