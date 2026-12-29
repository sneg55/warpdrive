import { eq, is } from "drizzle-orm";
import { PgTransaction } from "drizzle-orm/pg-core";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { type Deal, deals } from "@/db/schema/deals";
import { dealHooks } from "@/extensions/server/dealHooks";
import { SIG } from "@/features/identity/actions/sig";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import type { DealMergeEvent, DealWonEvent, DealWonOrigin } from "@/types/extensionDealHooks";
import { ok, type Result } from "@/types/result";

export interface DealChange {
  before: Pick<Deal, "status">;
  after: Deal;
  actorId: string;
  origin: DealWonOrigin;
}

function wonEvent({ before, after, actorId, origin }: DealChange): DealWonEvent | null {
  if (before.status === "won" || after.status !== "won") return null;
  return { deal: after, previousStatus: before.status, actorId, origin };
}

async function dealLeftByHook(
  tx: DbOrTx,
  dealId: string,
  hooked: Result<void, AppError>,
  signal: AbortSignal,
): Promise<Result<Deal, AppError>> {
  if (!hooked.ok) return hooked;
  signal.throwIfAborted();
  const [deal] = await tx.select().from(deals).where(eq(deals.id, dealId));
  if (deal === undefined) {
    throw new AppError(ERROR_IDS.DB_INVARIANT, "a deal hook removed the deal row", { dealId });
  }
  return ok(deal);
}

export function hasWonHook(): boolean {
  return dealHooks.won !== undefined;
}

export async function runWonHook(
  tx: DbOrTx,
  change: DealChange,
  signal: AbortSignal,
): Promise<Result<Deal, AppError>> {
  const event = wonEvent(change);
  if (event === null || dealHooks.won === undefined) return ok(change.after);
  return dealLeftByHook(tx, event.deal.id, await dealHooks.won(tx, event, signal), signal);
}

export async function runAfterWonHook(db: DbOrTx, change: DealChange): Promise<void> {
  if (is(db, PgTransaction)) return;
  const event = wonEvent(change);
  if (event === null || dealHooks.afterWon === undefined) return;
  try {
    await dealHooks.afterWon(db, event, SIG());
  } catch (err: unknown) {
    console.warn("afterWon deal hook failed (best-effort)", { err });
  }
}

export async function runOwnerChangedHook(
  tx: DbOrTx,
  change: { before: Pick<Deal, "ownerId">; after: Deal; actorId: string },
  signal: AbortSignal,
): Promise<Result<Deal, AppError>> {
  const { before, after, actorId } = change;
  if (before.ownerId === after.ownerId || dealHooks.ownerChanged === undefined) return ok(after);
  const event = { deal: after, previousOwnerId: before.ownerId, actorId };
  return dealLeftByHook(tx, after.id, await dealHooks.ownerChanged(tx, event, signal), signal);
}

export async function runMergeHook(
  name: "beforeMerge" | "merged",
  tx: DbOrTx,
  event: DealMergeEvent,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  return dealHooks[name]?.(tx, event, signal) ?? ok(undefined);
}
