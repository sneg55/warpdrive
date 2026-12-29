import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { BOARD_EVENT, dealChannel, dealMovedChannel } from "@/constants/boardChannels";
import { CHANGE_FIELD_MERGED_DEAL } from "@/constants/changeLogFields";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { deals } from "@/db/schema/deals";
import { lockLinkedActivities } from "@/features/activities/lockLinkedActivities";
import { recordChange } from "@/features/collaboration/changeLog";
import { loadEditableDeal } from "@/features/deals/dealAuth";
import { runMergeHook } from "@/features/deals/dealHookRunner";
import { lockImportMutation } from "@/features/import/importLock";
import { repointMappings } from "@/features/import/repointMappings";
import { enqueueDealSearchRefresh } from "@/features/intercom/dealSearch/enqueue";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { publishBoardEvent } from "@/server/realtime/events";
import { resultTransaction } from "@/server/resultTransaction";
import { err, ok, type Result } from "@/types/result";
import { repointDealChildren } from "./mergeReparent";

export const mergeDealsInput = z.object({
  targetDealId: z.string().uuid(),
  sourceDealId: z.string().uuid(),
  expectedTargetUpdatedAt: z.string().datetime(),
  expectedSourceUpdatedAt: z.string().datetime(),
});

class MergeConflict extends Error {}

async function casTouch(tx: DbOrTx, id: string, expected: string): Promise<void> {
  const now = new Date();
  const [row] = await tx
    .update(deals)
    .set({ updatedAt: now })
    .where(
      and(
        eq(deals.id, id),
        isNull(deals.deletedAt),
        sql`date_trunc('milliseconds', ${deals.updatedAt}) = ${expected}::timestamptz`,
      ),
    )
    .returning({ id: deals.id });
  if (row === undefined) throw new MergeConflict();
}

export async function mergeDeals(
  db: Db,
  actor: PermSetUser,
  raw: unknown,
  signal: AbortSignal,
): Promise<Result<{ targetId: string }, AppError>> {
  const input = mergeDealsInput.parse(raw);
  signal.throwIfAborted();

  if (input.targetDealId === input.sourceDealId) {
    return err(
      new AppError(ERROR_IDS.DEAL_MERGE_SAME, "Cannot merge a deal into itself", {
        dealId: input.targetDealId,
      }),
    );
  }

  const target = await loadEditableDeal(db, actor, input.targetDealId, signal);
  if (!target.ok) return target;
  const source = await loadEditableDeal(db, actor, input.sourceDealId, signal);
  if (!source.ok) return source;
  signal.throwIfAborted();

  const merge = {
    targetDealId: input.targetDealId,
    sourceDealId: input.sourceDealId,
    actorId: actor.id,
  };
  try {
    return await resultTransaction<{ targetId: string }>(db, async (tx) => {
      await lockImportMutation(tx, signal);
      await lockLinkedActivities(tx, { kind: "deal", id: input.sourceDealId }, signal);
      const allowed = await runMergeHook("beforeMerge", tx, merge, signal);
      if (!allowed.ok) return allowed;
      await casTouch(tx, input.targetDealId, input.expectedTargetUpdatedAt);
      const now = new Date();
      const [deleted] = await tx
        .update(deals)
        .set({ deletedAt: now, updatedAt: now })
        .where(
          and(
            eq(deals.id, input.sourceDealId),
            isNull(deals.deletedAt),
            sql`date_trunc('milliseconds', ${deals.updatedAt}) = ${input.expectedSourceUpdatedAt}::timestamptz`,
          ),
        )
        .returning({ id: deals.id });
      if (deleted === undefined) throw new MergeConflict();

      await repointDealChildren(tx, input.sourceDealId, input.targetDealId, signal);
      const hooked = await runMergeHook("merged", tx, merge, signal);
      if (!hooked.ok) return hooked;
      await repointMappings(tx, "deal", input.targetDealId, input.sourceDealId, signal);
      await enqueueDealSearchRefresh(tx, [input.targetDealId], signal);

      await recordChange(
        tx,
        {
          entityType: "deal",
          entityId: input.targetDealId,
          field: CHANGE_FIELD_MERGED_DEAL,
          oldValue: null,
          newValue: input.sourceDealId,
          actorId: actor.id,
        },
        signal,
      );

      await publishBoardEvent(
        tx,
        {
          channel: dealChannel(input.targetDealId),
          type: BOARD_EVENT.dealUpdated,
          actorId: actor.id,
          data: { dealId: input.targetDealId },
        },
        signal,
      );
      await publishBoardEvent(
        tx,
        {
          channel: dealChannel(input.sourceDealId),
          type: BOARD_EVENT.dealUpdated,
          actorId: actor.id,
          data: { dealId: input.sourceDealId },
        },
        signal,
      );
      await publishBoardEvent(
        tx,
        {
          channel: dealMovedChannel(source.value.deal.pipelineId),
          type: BOARD_EVENT.dealUpdated,
          actorId: actor.id,
          data: { dealId: input.sourceDealId, pipelineId: source.value.deal.pipelineId },
        },
        signal,
      );

      return ok({ targetId: input.targetDealId });
    });
  } catch (e) {
    if (e instanceof MergeConflict) {
      return err(
        new AppError(ERROR_IDS.DEAL_PRECONDITION, "A deal changed before merge (stale)", {
          targetDealId: input.targetDealId,
          sourceDealId: input.sourceDealId,
        }),
      );
    }
    throw e;
  }
}
