import { eq } from "drizzle-orm";
import { CHANGE_FIELD_STATUS } from "@/constants/changeLogFields";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { deals } from "@/db/schema/deals";
import { recordChange } from "@/features/collaboration/changeLog";
import { changeStage } from "@/features/deal-workspace/changeStage";
import { lostStatusValue } from "@/features/deal-workspace/lostStatusValue";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { loadEditableDeal } from "./dealAuth";
import { updateDeal } from "./dealUpdate";
import { listActiveLostReasonOptions } from "./lostReasonPolicy";
import type { DealUpdateInput } from "./schemas";

type DealRow = typeof deals.$inferSelect;

export type DealPatchInput = Omit<DealUpdateInput, "dealId" | "expectedUpdatedAt"> & {
  stageId?: string;
};

export interface PatchedDeal {
  before: DealRow;
  after: DealRow;
}

class PatchRollback extends Error {
  constructor(readonly error: AppError) {
    super("deal patch rolled back");
  }
}

function unwrap<T>(result: Result<T, AppError>): T {
  if (!result.ok) throw new PatchRollback(result.error);
  return result.value;
}

function checkTransition(deal: DealRow, status: DealRow["status"]): Result<void, AppError> {
  if (deal.status === "open" || deal.status === status) return ok(undefined);
  return err(
    new AppError(
      ERROR_IDS.DEAL_STATUS_TRANSITION_INVALID,
      `A ${deal.status} deal cannot become ${status}`,
      { dealId: deal.id },
    ),
  );
}

async function statusLogValue(tx: DbOrTx, deal: DealRow, signal: AbortSignal): Promise<unknown> {
  if (deal.status !== "lost") return deal.status;
  const options = await listActiveLostReasonOptions(tx, signal);
  const reason = options.find((option) => option.id === deal.lostReasonId);
  return lostStatusValue(reason?.name, deal.lostReason);
}

async function applyPatch(
  tx: DbOrTx,
  actor: PermSetUser,
  dealId: string,
  input: DealPatchInput,
  signal: AbortSignal,
): Promise<PatchedDeal> {
  await tx.select({ id: deals.id }).from(deals).where(eq(deals.id, dealId)).for("update");
  const before = unwrap(await loadEditableDeal(tx, actor, dealId, signal)).deal;
  if (input.status !== undefined) unwrap(checkTransition(before, input.status));

  const { stageId, ...fields } = input;
  let after = before;
  if (stageId !== undefined && stageId !== before.stageId) {
    const expectedUpdatedAt = after.updatedAt.toISOString();
    after = unwrap(
      await changeStage(tx, actor, { dealId, toStageId: stageId, expectedUpdatedAt }, signal),
    );
  }
  if (Object.keys(fields).length > 0) {
    const expectedUpdatedAt = after.updatedAt.toISOString();
    after = unwrap(await updateDeal(tx, actor, { ...fields, dealId, expectedUpdatedAt }, signal));
  }
  if (after.status !== before.status) {
    await recordChange(
      tx,
      {
        entityType: "deal",
        entityId: dealId,
        field: CHANGE_FIELD_STATUS,
        oldValue: before.status,
        newValue: await statusLogValue(tx, after, signal),
        actorId: actor.id,
      },
      signal,
    );
  }
  return { before, after };
}

export async function patchDealAtomically(
  db: Db,
  actor: PermSetUser,
  dealId: string,
  input: DealPatchInput,
  signal: AbortSignal,
): Promise<Result<PatchedDeal, AppError>> {
  try {
    return ok(await db.transaction((tx) => applyPatch(tx, actor, dealId, input, signal)));
  } catch (e) {
    if (e instanceof PatchRollback) return err(e.error);
    throw e;
  }
}
