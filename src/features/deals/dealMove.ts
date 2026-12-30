import { and, eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { deals } from "@/db/schema/deals";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { midpoint } from "./boardPosition";
import { loadEditableDeal } from "./dealAuth";
import { positionBelowStage, resolveMoveTarget } from "./moveTarget";
import { publishDealMove, recordDealMove } from "./recordDealMove";
import { dealMoveInput } from "./schemas";

export async function moveDeal(
  db: DbOrTx,
  session: PermSetUser,
  raw: unknown,
  signal: AbortSignal,
): Promise<Result<typeof deals.$inferSelect, AppError>> {
  const input = dealMoveInput.parse(raw);
  signal.throwIfAborted();

  const editable = await loadEditableDeal(db, session, input.dealId, signal);
  if (editable.ok === false) return editable;
  const { deal } = editable.value;

  const target = await resolveMoveTarget(db, session, deal, input, signal);
  if (!target.ok) return target;
  const to = target.value;

  const { beforePosition, afterPosition, expectedUpdatedAt: expectedIso } = input;
  const stageChanged = to.stageId !== deal.stageId;
  const neighborsUnknown =
    to.pipelineId !== deal.pipelineId && beforePosition === null && afterPosition === null;

  return db.transaction(async (tx) => {
    const position = neighborsUnknown
      ? await positionBelowStage(tx, to.stageId, signal)
      : midpoint(beforePosition, afterPosition);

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
      throw new AppError(ERROR_IDS.DB_INVARIANT, "moveDeal: UPDATE RETURNING produced undefined");
    }

    const move = { dealId: row.id, actorId: session.id, from: deal, to };
    await recordDealMove(tx, move, signal);
    await publishDealMove(tx, { ...move, boardPosition: row.boardPosition }, signal);

    return ok(row);
  });
}
