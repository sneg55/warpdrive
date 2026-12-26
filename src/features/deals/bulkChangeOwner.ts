import { and, eq, inArray, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { deals } from "@/db/schema/deals";
import { users } from "@/db/schema/identity";
import { changeOwner } from "@/features/deal-workspace/changeOwner";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { loadEditableDeal } from "./dealAuth";
import type { BulkOwnerInput } from "./schemas";

export interface BulkOwnerRow {
  dealId: string;
  outcome: "changed" | "unchanged" | "skipped" | "not_found";
}

interface LockedDeal {
  id: string;
  ownerId: string;
  updatedAt: Date;
}

async function lockActiveUser(tx: DbOrTx, userId: string): Promise<boolean> {
  const rows = await tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isActive, true)))
    .for("share");
  return rows.length > 0;
}

async function lockDeals(tx: DbOrTx, dealIds: string[]): Promise<Map<string, LockedDeal>> {
  const rows = await tx
    .select({ id: deals.id, ownerId: deals.ownerId, updatedAt: deals.updatedAt })
    .from(deals)
    .where(and(inArray(deals.id, dealIds), isNull(deals.deletedAt)))
    .orderBy(deals.id)
    .for("no key update");
  return new Map(rows.map((row) => [row.id, row]));
}

async function changeLockedDeal(
  tx: DbOrTx,
  actor: PermSetUser,
  deal: LockedDeal,
  ownerId: string,
  signal: AbortSignal,
): Promise<BulkOwnerRow["outcome"]> {
  if (deal.ownerId === ownerId) {
    const seen = await loadEditableDeal(tx, actor, deal.id, signal);
    return !seen.ok && seen.error.id === ERROR_IDS.DEAL_NOT_FOUND ? "not_found" : "unchanged";
  }
  const expectedUpdatedAt = deal.updatedAt.toISOString();
  const r = await changeOwner(tx, actor, { dealId: deal.id, ownerId, expectedUpdatedAt }, signal);
  if (r.ok) return "changed";
  return r.error.id === ERROR_IDS.DEAL_NOT_FOUND ? "not_found" : "skipped";
}

export async function bulkChangeOwner(
  db: Db,
  actor: PermSetUser,
  input: BulkOwnerInput,
  signal: AbortSignal,
): Promise<Result<BulkOwnerRow[], AppError>> {
  const { ownerId } = input;
  const dealIds = [...new Set(input.dealIds)];
  signal.throwIfAborted();

  return db.transaction(async (tx) => {
    if (!(await lockActiveUser(tx, ownerId))) {
      return err(
        new AppError(ERROR_IDS.USER_NOT_FOUND, "New owner not found or inactive", { ownerId }),
      );
    }
    signal.throwIfAborted();

    const locked = await lockDeals(tx, dealIds);
    const rows: BulkOwnerRow[] = [];
    for (const dealId of dealIds) {
      signal.throwIfAborted();
      const deal = locked.get(dealId);
      if (deal === undefined) {
        rows.push({ dealId, outcome: "not_found" });
        continue;
      }
      rows.push({ dealId, outcome: await changeLockedDeal(tx, actor, deal, ownerId, signal) });
    }
    signal.throwIfAborted();
    return ok(rows);
  });
}
