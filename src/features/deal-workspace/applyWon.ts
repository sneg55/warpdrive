import { and, eq, isNull } from "drizzle-orm";
import { BOARD_EVENT, dealChannel } from "@/constants/boardChannels";
import { CHANGE_FIELD_STATUS } from "@/constants/changeLogFields";
import type { AppError } from "@/constants/errorIds";
import { type Deal, deals } from "@/db/schema/deals";
import { recordChange } from "@/features/collaboration/changeLog";
import { runWonHook } from "@/features/deals/dealHookRunner";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { publishBoardEvent } from "@/server/realtime/events";
import { resultTransaction } from "@/server/resultTransaction";
import type { DealWonOrigin } from "@/types/extensionDealHooks";
import { ok, type Result } from "@/types/result";

export interface ApplyWonArgs {
  actorId: string;
  wonTime: Date;
  origin: DealWonOrigin;
}

export interface AppliedWon {
  before: Deal;
  after: Deal;
}

export async function applyWon(
  db: DbOrTx,
  dealId: string,
  args: ApplyWonArgs,
  signal: AbortSignal,
): Promise<Result<AppliedWon | null, AppError>> {
  signal.throwIfAborted();
  const { actorId, wonTime, origin } = args;
  return resultTransaction<AppliedWon | null>(db, async (tx) => {
    signal.throwIfAborted();
    const [before] = await tx
      .select()
      .from(deals)
      .where(and(eq(deals.id, dealId), isNull(deals.deletedAt)))
      .for("no key update");
    signal.throwIfAborted();
    if (before === undefined || before.status === "won") return ok(null);

    const [row] = await tx
      .update(deals)
      .set({ status: "won", wonTime, lostTime: null, lostReason: null, lostReasonId: null })
      .where(eq(deals.id, dealId))
      .returning();
    if (row === undefined) return ok(null);

    await recordChange(
      tx,
      {
        entityType: "deal",
        entityId: dealId,
        field: CHANGE_FIELD_STATUS,
        oldValue: before.status,
        newValue: "won",
        actorId,
      },
      signal,
    );

    const hooked = await runWonHook(tx, { before, after: row, actorId, origin }, signal);
    if (!hooked.ok) return hooked;

    await publishBoardEvent(
      tx,
      {
        channel: dealChannel(dealId),
        type: BOARD_EVENT.dealUpdated,
        actorId,
        data: { dealId },
      },
      signal,
    );

    return ok({ before, after: hooked.value });
  });
}
