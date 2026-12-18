import { ERROR_IDS } from "@/constants/errorIds";

export function isSyncPausedError(lastErrorId: string | null | undefined): boolean {
  return lastErrorId === ERROR_IDS.GMAIL_SYNC_PAUSED;
}
