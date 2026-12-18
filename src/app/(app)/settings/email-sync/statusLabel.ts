import {
  type MailboxSyncHealth,
  type MailboxSyncRow,
  mailboxSyncHealth,
} from "@/features/email/syncHealth";
import { isSyncPausedError } from "@/features/email/syncPausePredicate";
import { EMAIL_SYNC_STRINGS } from "./strings";

export type MailboxDisplayHealth = MailboxSyncHealth;

export function mailboxDisplayHealth(
  row: MailboxSyncRow | null,
  now: Date | null,
): MailboxDisplayHealth {
  if (row === null || row.status === "disconnected") return "disconnected";
  if (isSyncPausedError(row.lastErrorId)) return "paused";
  if (row.status === "error") return "stalled";
  if (now === null) return "syncing";
  return mailboxSyncHealth(row, now);
}

export function mailboxStatusLabel(row: MailboxSyncRow | null, now: Date | null): string {
  switch (mailboxDisplayHealth(row, now)) {
    case "disconnected":
      return EMAIL_SYNC_STRINGS.statusDisconnected;
    case "stalled":
      return EMAIL_SYNC_STRINGS.statusStalled;
    case "paused":
      return EMAIL_SYNC_STRINGS.statusPaused;
    case "syncing":
      return EMAIL_SYNC_STRINGS.statusConnected;
  }
}

export function mailboxDotClass(health: MailboxDisplayHealth): string {
  if (health === "syncing") return "bg-green-500";
  if (health === "stalled") return "bg-warning";
  if (health === "paused") return "bg-destructive";
  return "bg-muted-foreground/40";
}
