import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { listDefs } from "@/features/custom-fields/defsRepo";
import { buildCustomFieldsSchema } from "@/features/custom-fields/validate";
import { validateCustomFieldsPartial } from "@/features/custom-fields/validateForTarget";
import { err, ok, type Result } from "@/types/result";

export async function validateContactCustomFields(
  db: Db,
  entity: "person" | "organization",
  values: Record<string, unknown>,
  signal: AbortSignal,
  options: { requireImportant?: boolean } = {},
): Promise<Result<Record<string, unknown>, AppError>> {
  const defs = await listDefs(db, entity, {}, signal);
  const parsed = buildCustomFieldsSchema(defs, options).safeParse(values);
  if (parsed.success === false) {
    return err(
      new AppError(ERROR_IDS.CF_VALUE_INVALID, "custom fields invalid", {
        issues: parsed.error.issues,
      }),
    );
  }
  return ok(parsed.data);
}

export type CustomFieldsUpdateMode = "replace" | "merge";

export async function resolveContactCustomFields(
  db: Db,
  entity: "person" | "organization",
  current: Record<string, unknown>,
  sent: Record<string, unknown> | undefined,
  mode: CustomFieldsUpdateMode,
  signal: AbortSignal,
): Promise<Result<Record<string, unknown>, AppError>> {
  if (sent === undefined) return ok(current);
  if (mode === "replace") return validateContactCustomFields(db, entity, sent, signal);
  const validated = await validateCustomFieldsPartial(db, entity, sent, signal);
  return validated.ok ? ok({ ...current, ...validated.value }) : validated;
}
