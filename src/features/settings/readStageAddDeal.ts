import { eq } from "drizzle-orm";
import { settings } from "@/db/schema/system";
import type { DbOrTx } from "@/server/realtime/channelVersions";

export async function isStageAddDealOn(db: DbOrTx, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  const [row] = await db
    .select({ on: settings.stageAddDealEnabled })
    .from(settings)
    .where(eq(settings.id, true));
  signal.throwIfAborted();
  return row?.on ?? true;
}
