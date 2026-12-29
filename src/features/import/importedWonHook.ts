import { eq } from "drizzle-orm";
import { deals } from "@/db/schema/deals";
import { hasWonHook, runWonHook } from "@/features/deals/dealHookRunner";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { authorityError, type RowError } from "./commitHelpers";

export async function runImportedWonHook(
  tx: DbOrTx,
  args: { dealId: string; actorId: string },
  signal: AbortSignal,
): Promise<Result<void, RowError[]>> {
  if (!hasWonHook()) return ok(undefined);
  signal.throwIfAborted();
  const [deal] = await tx.select().from(deals).where(eq(deals.id, args.dealId));
  if (deal === undefined) return ok(undefined);
  const hooked = await runWonHook(
    tx,
    { before: { status: "open" }, after: deal, actorId: args.actorId, origin: "import" },
    signal,
  );
  return hooked.ok ? ok(undefined) : err(authorityError(hooked.error));
}
