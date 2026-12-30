import { and, desc, eq, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { deals } from "@/db/schema/deals";
import { pipelines } from "@/db/schema/pipelines";
import { stages } from "@/db/schema/stages";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { midpoint } from "./boardPosition";

export interface PipelineStage {
  pipelineId: string;
  stageId: string;
}

async function requireVisiblePipeline(
  db: DbOrTx,
  session: PermSetUser,
  pipelineId: string,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  const [pipeline] = await db
    .select({ groupId: pipelines.visibilityGroupId })
    .from(pipelines)
    .where(and(eq(pipelines.id, pipelineId), eq(pipelines.isArchived, false)));
  signal.throwIfAborted();
  const visible =
    pipeline !== undefined &&
    (session.type === "admin" ||
      pipeline.groupId === null ||
      session.groupIds.has(pipeline.groupId));
  if (visible) return ok(undefined);
  return err(
    new AppError(
      ERROR_IDS.PIPELINE_NOT_FOUND,
      "Pipeline not found, archived, or not visible to you",
      { pipelineId },
    ),
  );
}

export async function resolveMoveTarget(
  db: DbOrTx,
  session: PermSetUser,
  from: PipelineStage,
  input: { toStageId: string; toPipelineId?: string },
  signal: AbortSignal,
): Promise<Result<PipelineStage, AppError>> {
  const pipelineId = input.toPipelineId ?? from.pipelineId;
  const leavesPipeline = pipelineId !== from.pipelineId;
  if (leavesPipeline) {
    const visible = await requireVisiblePipeline(db, session, pipelineId, signal);
    if (!visible.ok) return visible;
  }

  const [stage] = await db
    .select({ id: stages.id })
    .from(stages)
    .where(and(eq(stages.id, input.toStageId), eq(stages.pipelineId, pipelineId)));
  signal.throwIfAborted();
  if (stage !== undefined) return ok({ pipelineId, stageId: stage.id });
  return err(
    new AppError(
      ERROR_IDS.DEAL_STAGE_MISMATCH,
      leavesPipeline
        ? "Stage does not belong to the target pipeline"
        : "Stage does not belong to the deal's pipeline",
      { stageId: input.toStageId, pipelineId },
    ),
  );
}

export async function resolveBulkTarget(
  db: DbOrTx,
  session: PermSetUser,
  { toStageId, toPipelineId }: { toStageId: string; toPipelineId?: string },
  signal: AbortSignal,
): Promise<Result<PipelineStage, AppError>> {
  if (toPipelineId !== undefined) {
    const visible = await requireVisiblePipeline(db, session, toPipelineId, signal);
    if (!visible.ok) return visible;
  }
  const [stage] = await db
    .select({ stageId: stages.id, pipelineId: stages.pipelineId })
    .from(stages)
    .where(eq(stages.id, toStageId));
  signal.throwIfAborted();
  if (stage === undefined) {
    return err(
      new AppError(ERROR_IDS.DEAL_STAGE_MISMATCH, "Target stage not found", { toStageId }),
    );
  }
  if (toPipelineId !== undefined && stage.pipelineId !== toPipelineId) {
    return err(
      new AppError(ERROR_IDS.DEAL_STAGE_MISMATCH, "Stage does not belong to the target pipeline", {
        toStageId,
        toPipelineId,
      }),
    );
  }
  return ok(stage);
}

export async function positionBelowStage(
  db: DbOrTx,
  stageId: string,
  signal: AbortSignal,
): Promise<string> {
  const [bottom] = await db
    .select({ position: deals.boardPosition })
    .from(deals)
    .where(and(eq(deals.stageId, stageId), isNull(deals.deletedAt)))
    .orderBy(desc(deals.boardPosition))
    .limit(1);
  signal.throwIfAborted();
  return midpoint(bottom?.position ?? null, null);
}
