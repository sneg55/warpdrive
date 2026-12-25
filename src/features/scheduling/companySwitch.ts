import { eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { settings } from "@/db/schema/system";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err } from "@/types/result";

export async function isSchedulerOn(db: DbOrTx, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted();
  const [row] = await db
    .select({ on: settings.schedulerEnabled })
    .from(settings)
    .where(eq(settings.id, true));
  signal.throwIfAborted();
  return row?.on ?? true;
}

export function schedulerSwitchedOff() {
  return err(new AppError(ERROR_IDS.SCHED_SWITCHED_OFF, "the meeting scheduler is turned off"));
}
