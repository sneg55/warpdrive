import { and, eq, sql } from "drizzle-orm";
import { BOARD_EVENT, dealChannel, dealMovedChannel } from "@/constants/boardChannels";
import { CHANGE_FIELD_OWNER_ID } from "@/constants/changeLogFields";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Deal } from "@/db/schema/deals";
import { deals } from "@/db/schema/deals";
import { users } from "@/db/schema/identity";
import { recordChange } from "@/features/collaboration/changeLog";
import { loadEditableDeal, toVisibleDeal } from "@/features/deals/dealAuth";
import { runOwnerChangedHook } from "@/features/deals/dealHookRunner";
import { changeOwnerInput } from "@/features/deals/schemas";
import { can } from "@/features/permissions/can";
import { permDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { publishBoardEvent } from "@/server/realtime/events";
import { resultTransaction } from "@/server/resultTransaction";
import { err, type Result } from "@/types/result";

export async function changeOwner(
  db: DbOrTx,
  actor: PermSetUser,
  raw: unknown,
  signal: AbortSignal,
): Promise<Result<Deal, AppError>> {
  const input = changeOwnerInput.parse(raw);
  signal.throwIfAborted();

  const editable = await loadEditableDeal(db, actor, input.dealId, signal);
  if (editable.ok === false) return editable;
  const { deal, pipelineVisibilityGroupId } = editable.value;

  if (!can(actor, "deal.changeOwner", toVisibleDeal(deal, pipelineVisibilityGroupId))) {
    return err(
      permDenied(actor, "deal.changeOwner", toVisibleDeal(deal, pipelineVisibilityGroupId), {
        userId: actor.id,
        dealId: input.dealId,
      }),
    );
  }
  signal.throwIfAborted();

  const [target] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, input.ownerId), eq(users.isActive, true)));
  if (target === undefined) {
    return err(
      new AppError(ERROR_IDS.USER_NOT_FOUND, "New owner not found or inactive", {
        ownerId: input.ownerId,
      }),
    );
  }
  signal.throwIfAborted();

  const expectedIso = input.expectedUpdatedAt;

  return resultTransaction<Deal>(db, async (tx) => {
    const updated = await tx
      .update(deals)
      .set({ ownerId: input.ownerId, updatedAt: new Date() })
      .where(
        and(
          eq(deals.id, input.dealId),
          sql`date_trunc('milliseconds', ${deals.updatedAt}) = ${expectedIso}::timestamptz`,
        ),
      )
      .returning();

    if (updated.length === 0) {
      return err(
        new AppError(ERROR_IDS.DEAL_PRECONDITION, "Deal was modified by a concurrent request", {
          dealId: input.dealId,
        }),
      );
    }

    const row = updated[0];
    if (row === undefined) {
      throw new AppError(
        ERROR_IDS.DB_INVARIANT,
        "changeOwner: UPDATE RETURNING produced undefined",
      );
    }

    await recordChange(
      tx,
      {
        entityType: "deal",
        entityId: input.dealId,
        field: CHANGE_FIELD_OWNER_ID,
        oldValue: deal.ownerId,
        newValue: row.ownerId,
        actorId: actor.id,
        stampAtWrite: true,
      },
      signal,
    );

    for (const channel of [dealChannel(row.id), dealMovedChannel(row.pipelineId)]) {
      await publishBoardEvent(
        tx,
        {
          channel,
          type: BOARD_EVENT.dealUpdated,
          actorId: actor.id,
          data: { dealId: row.id, pipelineId: row.pipelineId },
        },
        signal,
      );
    }

    return runOwnerChangedHook(tx, { before: deal, after: row, actorId: actor.id }, signal);
  });
}
