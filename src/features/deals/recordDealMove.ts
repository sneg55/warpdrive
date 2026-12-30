import { BOARD_EVENT, dealMovedChannel } from "@/constants/boardChannels";
import { CHANGE_FIELD_PIPELINE_ID, CHANGE_FIELD_STAGE_ID } from "@/constants/changeLogFields";
import { recordChange } from "@/features/collaboration/changeLog";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { publishBoardEvent } from "@/server/realtime/events";
import type { PipelineStage } from "./moveTarget";

export interface DealMove {
  dealId: string;
  actorId: string;
  from: PipelineStage;
  to: PipelineStage;
}

export async function recordDealMove(
  tx: DbOrTx,
  { dealId, actorId, from, to }: DealMove,
  signal: AbortSignal,
): Promise<void> {
  const line = { entityType: "deal" as const, entityId: dealId, actorId };
  await recordChange(
    tx,
    {
      ...line,
      field: CHANGE_FIELD_PIPELINE_ID,
      oldValue: from.pipelineId,
      newValue: to.pipelineId,
    },
    signal,
  );
  await recordChange(
    tx,
    { ...line, field: CHANGE_FIELD_STAGE_ID, oldValue: from.stageId, newValue: to.stageId },
    signal,
  );
}

export function inBoardLockOrder<T extends { pipelineId: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.pipelineId.localeCompare(b.pipelineId));
}

export async function publishDealsUpdated(
  tx: DbOrTx,
  actorId: string,
  updated: { dealId: string; pipelineId: string }[],
  signal: AbortSignal,
): Promise<void> {
  for (const { dealId, pipelineId } of inBoardLockOrder(updated)) {
    await publishBoardEvent(
      tx,
      {
        channel: dealMovedChannel(pipelineId),
        type: BOARD_EVENT.dealUpdated,
        actorId,
        data: { dealId, pipelineId },
      },
      signal,
    );
  }
}

export async function publishPipelineChange(
  tx: DbOrTx,
  { dealId, actorId, from, to }: DealMove,
  signal: AbortSignal,
): Promise<void> {
  const boards = [from, to].map(({ pipelineId }) => ({ dealId, pipelineId }));
  await publishDealsUpdated(tx, actorId, boards, signal);
}

export async function publishDealMove(
  tx: DbOrTx,
  move: DealMove & { boardPosition: string },
  signal: AbortSignal,
): Promise<void> {
  if (move.from.pipelineId !== move.to.pipelineId) {
    await publishPipelineChange(tx, move, signal);
    return;
  }
  await publishBoardEvent(
    tx,
    {
      channel: dealMovedChannel(move.to.pipelineId),
      type: BOARD_EVENT.dealMoved,
      actorId: move.actorId,
      data: {
        dealId: move.dealId,
        fromStageId: move.from.stageId,
        toStageId: move.to.stageId,
        boardPosition: move.boardPosition,
      },
    },
    signal,
  );
}
