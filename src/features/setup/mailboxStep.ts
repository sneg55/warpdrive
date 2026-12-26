import { env } from "@/config/env";
import type { Db } from "@/db/client";
import { getActorMailboxStatus } from "@/features/email/mailboxOwnership";

export type MailboxStep = "unavailable" | "open" | "connected";

export async function readMailboxStep(
  db: Db,
  actorId: string,
  signal: AbortSignal,
): Promise<MailboxStep> {
  if (!env.googleConfigured && !env.IMAP_ENABLED) return "unavailable";
  const mailbox = await getActorMailboxStatus(db, actorId, signal);
  return mailbox?.status === "connected" ? "connected" : "open";
}
