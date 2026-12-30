import { and, eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { Deal } from "@/db/schema/deals";
import { deals } from "@/db/schema/deals";
import { loadEditableDeal } from "@/features/deals/dealAuth";
import { positionBelowStage, resolveMoveTarget } from "@/features/deals/moveTarget";
import { publishDealMove, recordDealMove } from "@/features/deals/recordDealMove";
import { changeStageInput } from "@/features/deals/schemas";
import type { PermSetUser } from "@/features/permissions/effective";
import { err, ok, type Result } from "@/types/result";

export async function changeStage(
  db: Db,
  actor: PermSetUser,
  raw: unknown,
  signal: AbortSignal,
): Promise<Result<Deal, AppError>> {
  const input = changeStageInput.parse(raw);
  signal.throwIfAborted();

  const editable = await loadEditableDeal(db, actor, input.dealId, signal);
  if (editable.ok === false) return editable;
  const { deal } = editable.value;

  const target = await resolveMoveTarget(db, actor, deal, input, signal);
  if (!target.ok) return target;
  const to = target.value;

  const expectedIso = input.expectedUpdatedAt;
  const stageChanged = to.stageId !== deal.stageId;

  return db.transaction(async (tx) => {
    const position = await positionBelowStage(tx, to.stageId, signal);

    const updated = await tx
      .update(deals)
      .set({
        pipelineId: to.pipelineId,
        stageId: to.stageId,
        boardPosition: position,
        ...(stageChanged ? { stageEnteredAt: new Date() } : {}),
        updatedAt: new Date(),
      })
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
        "changeStage: UPDATE RETURNING produced undefined",
      );
    }

    const move = { dealId: row.id, actorId: actor.id, from: deal, to };
    await recordDealMove(tx, move, signal);
    await publishDealMove(tx, { ...move, boardPosition: row.boardPosition }, signal);

    return ok(row);
  });
}
