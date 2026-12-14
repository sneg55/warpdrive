import { ERROR_IDS } from "@/constants/errorIds";
import type { ClientError } from "@/types/actionResult";
import { createStageAction, deleteStageAction, updateStageAction } from "./pipelineEditActions";
import type { StageOps } from "./stageDiff";

interface StageOpsProgress {
  createdIds: string[];
  settledDeletes: string[];
}

export type ApplyStageOpsResult =
  | ({ ok: true } & StageOpsProgress)
  | ({ ok: false; error: ClientError; failedDeleteId?: string } & StageOpsProgress);

export async function applyStageOps(
  pipelineId: string,
  ops: StageOps,
  csrf: string | null,
): Promise<ApplyStageOpsResult> {
  const createdIds: string[] = [];
  const settledDeletes: string[] = [];
  const failed = (error: ClientError, failedDeleteId?: string): ApplyStageOpsResult => ({
    ok: false,
    error,
    createdIds,
    settledDeletes,
    ...(failedDeleteId === undefined ? {} : { failedDeleteId }),
  });
  try {
    for (const op of ops.deletes) {
      const r = await deleteStageAction(op, csrf);
      if (!r.ok) return failed(r.error, op.stageId);
      settledDeletes.push(op.stageId);
    }
    for (const c of ops.creates) {
      const r = await createStageAction({ pipelineId, ...c }, csrf);
      if (!r.ok) return failed(r.error);
      createdIds.push(r.value.id);
    }
    for (const u of ops.updates) {
      const r = await updateStageAction(u, csrf);
      if (!r.ok) return failed(r.error);
    }
  } catch {
    return failed({ id: ERROR_IDS.UI_ACTION_UNCONFIRMED });
  }
  return { ok: true, createdIds, settledDeletes };
}
