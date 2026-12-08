import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";

const HIDDEN_LABELS = ["TRASH", "SPAM"] as const;

function isThreadFullyTrashed(messages: { labelIds: string[] }[]): boolean {
  return (
    messages.length > 0 &&
    messages.every((m) => HIDDEN_LABELS.some((label) => m.labelIds.includes(label)))
  );
}

export async function markThreadTrashed(
  db: Db,
  accountId: string,
  providerThreadId: string,
): Promise<void> {
  await db.execute(sql`
    UPDATE email_threads SET trashed_at = now()
    WHERE account_id = ${accountId} AND trashed_at IS NULL AND provider_thread_id = ${providerThreadId}
  `);
}

export async function reconcileThreadTrash(
  db: Db,
  accountId: string,
  providerThreadId: string,
  messages: { labelIds: string[] }[],
): Promise<void> {
  if (isThreadFullyTrashed(messages)) {
    await markThreadTrashed(db, accountId, providerThreadId);
    return;
  }
  await db.execute(sql`
    UPDATE email_threads SET trashed_at = NULL
    WHERE account_id = ${accountId} AND provider_thread_id = ${providerThreadId}
  `);
}
