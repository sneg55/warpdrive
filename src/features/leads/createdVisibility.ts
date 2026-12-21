import { and, eq, isNull } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { leads } from "@/db/schema";
import type { EntityCreateSession } from "@/features/permissions/entityCreate";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { ok, type Result } from "@/types/result";
import { createLead } from "./leadActions";
import type { LeadCreateInput } from "./schemas";
import { leadVisibilityClause } from "./visibility";

export type CreatedLead = {
  lead: typeof leads.$inferSelect;
  visible: boolean;
};

export async function createLeadWithVisibility(
  db: Db,
  session: EntityCreateSession,
  input: LeadCreateInput,
  signal: AbortSignal,
): Promise<Result<CreatedLead, AppError>> {
  return db.transaction(async (tx) => {
    const created = await createLead(tx, session, input, signal);
    if (!created.ok) return created;
    const visible = await isLeadVisibleToSession(tx, session, created.value.id, signal);
    return ok({ lead: created.value, visible });
  });
}

export async function isLeadVisibleToSession(
  db: DbOrTx,
  session: EntityCreateSession,
  leadId: string,
  signal: AbortSignal,
): Promise<boolean> {
  const rows = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.id, leadId), isNull(leads.deletedAt), leadVisibilityClause(session)));
  signal.throwIfAborted();
  return rows.length > 0;
}
