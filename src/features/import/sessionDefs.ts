import type { CustomFieldDef } from "@/types/customFields";
import type { ImportTarget } from "./wizardState";

export function withSessionDefs(
  base: readonly CustomFieldDef[],
  created: readonly CustomFieldDef[],
  target: ImportTarget,
): CustomFieldDef[] {
  const known = new Set(base.map((d) => d.id));
  return [...base, ...created.filter((d) => d.targetEntity === target && !known.has(d.id))];
}
