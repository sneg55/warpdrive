import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { CustomFieldTarget, CustomFieldType } from "@/constants/customFieldTypes";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type CustomFieldDefRow, customFieldDefs } from "@/db/schema";
import { createDbCache } from "@/lib/dbCache";
import type { CustomFieldDef, CustomFieldOption } from "@/types/customFields";
import { err, ok, type Result } from "@/types/result";

const defsCache = createDbCache<CustomFieldDef[]>(10_000);

function defsCacheKey(target: CustomFieldTarget, includeArchived: boolean): string {
  return `${target}:${includeArchived ? "all" : "active"}`;
}

export function invalidateDefsCache(db: Db): void {
  defsCache.invalidate(db);
}

export type CreateDefInput = {
  targetEntity: CustomFieldTarget;
  type: CustomFieldType;
  name: string;
  options?: CustomFieldOption[];
  isRequired?: boolean;
  order?: number;
};

export function toDef(row: CustomFieldDefRow): CustomFieldDef {
  return {
    id: row.id,
    targetEntity: row.targetEntity,
    type: row.type,
    name: row.name,
    key: row.key,
    options: row.options,
    isRequired: row.isRequired,
    isImportant: row.isImportant,
    showInAddForm: row.showInAddForm,
    order: row.order,
    archivedAt: row.archivedAt,
  };
}

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export async function listDefs(
  db: Db,
  target: CustomFieldTarget,
  opts: { includeArchived?: boolean; bypassCache?: boolean },
  signal: AbortSignal,
): Promise<CustomFieldDef[]> {
  signal.throwIfAborted();
  const includeArchived = opts.includeArchived === true;
  const key = defsCacheKey(target, includeArchived);
  const cached = opts.bypassCache === true ? undefined : defsCache.get(db, key);
  if (cached !== undefined) return cached;
  const where = includeArchived
    ? eq(customFieldDefs.targetEntity, target)
    : and(eq(customFieldDefs.targetEntity, target), isNull(customFieldDefs.archivedAt));
  const rows = await db
    .select()
    .from(customFieldDefs)
    .where(where)
    .orderBy(asc(customFieldDefs.order), asc(customFieldDefs.id));
  const defs = rows.map(toDef);
  defsCache.set(db, key, defs);
  return defs;
}

export async function createDef(
  db: Db,
  input: CreateDefInput,
  signal: AbortSignal,
): Promise<Result<CustomFieldDef, AppError>> {
  signal.throwIfAborted();
  const key = slugify(input.name);
  if (key === "") {
    return err(
      new AppError(ERROR_IDS.CF_INPUT_INVALID, "custom-field name yields an empty key", {
        name: input.name,
      }),
    );
  }
  const existing = await db
    .select({ id: customFieldDefs.id })
    .from(customFieldDefs)
    .where(and(eq(customFieldDefs.targetEntity, input.targetEntity), eq(customFieldDefs.key, key)));
  if (existing.length > 0) {
    return err(
      new AppError(ERROR_IDS.CF_KEY_EXISTS, "custom-field key already exists", {
        target: input.targetEntity,
        key,
      }),
    );
  }
  const [row] = await db
    .insert(customFieldDefs)
    .values({
      targetEntity: input.targetEntity,
      type: input.type,
      name: input.name,
      key,
      options: input.options ?? [],
      isRequired: input.isRequired ?? false,
      order: input.order ?? 0,
    })
    .returning();
  if (row === undefined) {
    return err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "insert returned no rows", {}));
  }
  defsCache.invalidate(db);
  return ok(toDef(row));
}

export async function archiveDef(
  db: Db,
  id: string,
  signal: AbortSignal,
): Promise<Result<CustomFieldDef, AppError>> {
  signal.throwIfAborted();
  const [row] = await db
    .update(customFieldDefs)
    .set({ archivedAt: sql`coalesce(${customFieldDefs.archivedAt}, now())` })
    .where(eq(customFieldDefs.id, id))
    .returning();
  if (row === undefined) {
    return err(new AppError(ERROR_IDS.CF_DEF_NOT_FOUND, "custom-field def not found", { id }));
  }
  defsCache.invalidate(db);
  return ok(toDef(row));
}

export async function updateDefName(
  db: Db,
  input: { id: string; name: string },
  signal: AbortSignal,
): Promise<Result<CustomFieldDef, AppError>> {
  signal.throwIfAborted();
  const [row] = await db
    .update(customFieldDefs)
    .set({ name: input.name })
    .where(eq(customFieldDefs.id, input.id))
    .returning();
  if (row === undefined) {
    return err(
      new AppError(ERROR_IDS.CF_DEF_NOT_FOUND, "custom-field def not found", { id: input.id }),
    );
  }
  defsCache.invalidate(db);
  return ok(toDef(row));
}

export async function setDefFlags(
  db: Db,
  input: { id: string; isImportant: boolean; showInAddForm: boolean },
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  signal.throwIfAborted();
  const [row] = await db
    .update(customFieldDefs)
    .set({ isImportant: input.isImportant, showInAddForm: input.showInAddForm })
    .where(eq(customFieldDefs.id, input.id))
    .returning();
  if (row === undefined) {
    return err(
      new AppError(ERROR_IDS.CF_DEF_NOT_FOUND, "custom-field def not found", { id: input.id }),
    );
  }
  defsCache.invalidate(db);
  return ok(undefined);
}

export async function reorderDefs(
  db: Db,
  orderedIds: string[],
  signal: AbortSignal,
): Promise<Result<true, AppError>> {
  signal.throwIfAborted();
  await db.transaction(async (tx) => {
    for (let i = 0; i < orderedIds.length; i++) {
      const id = orderedIds[i];
      if (id === undefined) continue;
      await tx.update(customFieldDefs).set({ order: i }).where(eq(customFieldDefs.id, id));
    }
  });
  defsCache.invalidate(db);
  return ok(true);
}
