import { type SQL, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { importRows } from "@/db/schema";
import { err, ok, type Result } from "@/types/result";
import { loadOwnedBatch } from "./batchHelpers";
import { MULTI_OPTION_SEPARATOR } from "./coerceCustomCells";
import type { ImportActor } from "./commit";

export interface ColumnValuesInput {
  batchId: string;
  header: string;
  limit: number;
  splitMultiOption: boolean;
}

export interface ColumnValues {
  values: string[];
  truncated: boolean;
}

function cellParts(input: ColumnValuesInput): SQL {
  const cell = sql`${importRows.raw} ->> ${input.header}`;
  const separator = input.splitMultiOption ? MULTI_OPTION_SEPARATOR : null;
  return sql`unnest(case when ${separator}::text is null then array[${cell}] else string_to_array(${cell}, ${separator}::text) end) with ordinality as part(label, pos)`;
}

export async function distinctColumnValues(
  db: Db,
  actor: ImportActor,
  input: ColumnValuesInput,
  signal: AbortSignal,
): Promise<Result<ColumnValues, AppError>> {
  const owned = await loadOwnedBatch(db, actor, input.batchId, signal);
  if (owned.ok === false) return owned;
  if (!(owned.value.headers ?? []).includes(input.header)) {
    return err(
      new AppError(ERROR_IDS.IMPORT_COLUMN_UNKNOWN, "the batch has no such column", {
        batchId: input.batchId,
      }),
    );
  }
  signal.throwIfAborted();
  const rows = await db.execute<{ value: string }>(sql`
    select btrim(part.label) as value
    from ${importRows}, ${cellParts(input)}
    where ${importRows.batchId} = ${input.batchId} and btrim(part.label) <> ''
    group by 1
    order by min(array[${importRows.rowNumber}::bigint, part.pos])
    limit ${input.limit + 1}
  `);
  signal.throwIfAborted();
  const values = rows.rows.map((r) => r.value);
  return ok({ values: values.slice(0, input.limit), truncated: values.length > input.limit });
}
