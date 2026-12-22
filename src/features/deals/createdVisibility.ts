import { sql } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { deals } from "@/db/schema";
import type { EntityCreateSession } from "@/features/permissions/entityCreate";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { ok, type Result } from "@/types/result";
import { createDealFromParsed } from "./dealActions";
import { type DealCreateParsed, dealCreateInput } from "./schemas";
import { dealVisibilityClause } from "./visibility";

export type CreatedDeal = {
  deal: typeof deals.$inferSelect;
  visible: boolean;
};

export async function createDealWithVisibility(
  db: Db,
  session: EntityCreateSession,
  raw: unknown,
  signal: AbortSignal,
): Promise<Result<CreatedDeal, AppError>> {
  return createDealWithVisibilityFromParsed(db, session, dealCreateInput.parse(raw), signal);
}

export async function createDealWithVisibilityFromParsed(
  db: Db,
  session: EntityCreateSession,
  input: DealCreateParsed,
  signal: AbortSignal,
): Promise<Result<CreatedDeal, AppError>> {
  return db.transaction(async (tx) => {
    const created = await createDealFromParsed(tx, session, input, signal);
    if (!created.ok) return created;
    const visible = await isDealVisibleToSession(tx, session, created.value.id, signal);
    return ok({ deal: created.value, visible });
  });
}

export async function isDealVisibleToSession(
  db: DbOrTx,
  session: EntityCreateSession,
  dealId: string,
  signal: AbortSignal,
): Promise<boolean> {
  const result = await db.execute(sql`
    SELECT 1 FROM deals d
    JOIN pipelines p ON p.id = d.pipeline_id
    WHERE d.id = ${dealId} AND d.deleted_at IS NULL AND ${dealVisibilityClause(session)}
    LIMIT 1
  `);
  signal.throwIfAborted();
  return (result as unknown as { rows: unknown[] }).rows.length > 0;
}
