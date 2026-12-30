import { and, eq, isNull } from "drizzle-orm";
import { deals } from "@/db/schema/deals";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { type PipelineStage, positionBelowStage } from "./moveTarget";
import { publishPipelineChange, recordDealMove } from "./recordDealMove";

export interface BulkStageMove {
  dealId: string;
  fromPipelineId: string;
  to: PipelineStage;
  actorId: string;
}

export async function moveBulkRow(
  db: DbOrTx,
  { dealId, fromPipelineId, to, actorId }: BulkStageMove,
  signal: AbortSignal,
): Promise<"applied" | "errored"> {
  try {
    return await db.transaction(async (tx) => {
      const [from] = await tx
        .select({ stageId: deals.stageId, pipelineId: deals.pipelineId })
        .from(deals)
        .where(
          and(eq(deals.id, dealId), isNull(deals.deletedAt), eq(deals.pipelineId, fromPipelineId)),
        )
        .for("no key update");
      if (from === undefined) return "errored";

      const leavesPipeline = from.pipelineId !== to.pipelineId;
      await tx
        .update(deals)
        .set({
          pipelineId: to.pipelineId,
          stageId: to.stageId,
          ...(from.stageId !== to.stageId ? { stageEnteredAt: new Date() } : {}),
          ...(leavesPipeline
            ? { boardPosition: await positionBelowStage(tx, to.stageId, signal) }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(deals.id, dealId));

      const move = { dealId, actorId, from, to };
      await recordDealMove(tx, move, signal);
      if (leavesPipeline) await publishPipelineChange(tx, move, signal);
      return "applied";
    });
  } catch {
    return "errored";
  }
}
