import { eq, sql } from "drizzle-orm";
import { BOARD_EVENT, dealChannel, dealMovedChannel } from "@/constants/boardChannels";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { deals } from "@/db/schema";
import { recordChange } from "@/features/collaboration/changeLog";
import { loadEditableDeal, toVisibleDeal } from "@/features/deals/dealAuth";
import { can } from "@/features/permissions/can";
import { permDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import { deleteKeepingMeetings } from "@/features/scheduling/deleteKeepingMeetings";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { publishBoardEvent } from "@/server/realtime/events";
import { err, ok, type Result } from "@/types/result";

async function markDeleted(tx: DbOrTx, dealId: string): Promise<Result<{ id: string }, AppError>> {
  const [row] = await tx
    .update(deals)
    .set({ deletedAt: sql`now()` })
    .where(eq(deals.id, dealId))
    .returning({ id: deals.id });
  if (row === undefined) {
    throw new AppError(ERROR_IDS.DB_INVARIANT, "deleteDeal: UPDATE RETURNING produced undefined", {
      dealId,
    });
  }
  return ok(row);
}

export async function deleteDeal(
  db: DbOrTx,
  actor: PermSetUser,
  dealId: string,
  signal: AbortSignal,
): Promise<Result<{ id: string }, AppError>> {
  return db.transaction(async (tx) => {
    const editable = await loadEditableDeal(tx, actor, dealId, signal);
    if (editable.ok === false) return editable;
    const visible = toVisibleDeal(editable.value.deal, editable.value.pipelineVisibilityGroupId);
    if (!can(actor, "deal.delete", visible)) {
      return err(permDenied(actor, "deal.delete", visible, { dealId }));
    }

    const deleted = await deleteKeepingMeetings(
      tx,
      { kind: "deal", id: dealId },
      () => markDeleted(tx, dealId),
      signal,
    );
    if (!deleted.ok) return deleted;

    await recordChange(
      tx,
      {
        entityType: "deal",
        entityId: dealId,
        field: "deleted",
        oldValue: false,
        newValue: true,
        actorId: actor.id,
      },
      signal,
    );
    await publishBoardEvent(
      tx,
      {
        channel: dealChannel(dealId),
        type: BOARD_EVENT.dealUpdated,
        actorId: actor.id,
        data: { dealId },
      },
      signal,
    );
    await publishBoardEvent(
      tx,
      {
        channel: dealMovedChannel(editable.value.deal.pipelineId),
        type: BOARD_EVENT.dealUpdated,
        actorId: actor.id,
        data: { dealId, pipelineId: editable.value.deal.pipelineId },
      },
      signal,
    );
    return deleted;
  });
}
