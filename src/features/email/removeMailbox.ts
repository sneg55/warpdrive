import { sql } from "drizzle-orm";
import type { Db } from "@/db/client";

export async function removeMailbox(db: Db, accountId: string, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      DELETE FROM email_tracking_events
      WHERE message_id IN (SELECT id FROM email_messages WHERE account_id=${accountId})
         OR token_id IN (
           SELECT t.id FROM email_tracking_tokens t
           WHERE t.send_attempt_id IN (SELECT id FROM email_send_attempts WHERE account_id=${accountId})
              OR t.message_id IN (SELECT id FROM email_messages WHERE account_id=${accountId})
         )
    `);
    signal.throwIfAborted();
    await tx.execute(sql`
      DELETE FROM email_tracking_tokens
      WHERE message_id IN (SELECT id FROM email_messages WHERE account_id=${accountId})
         OR send_attempt_id IN (SELECT id FROM email_send_attempts WHERE account_id=${accountId})
    `);
    signal.throwIfAborted();
    await tx.execute(sql`DELETE FROM email_send_attempts WHERE account_id=${accountId}`);
    signal.throwIfAborted();
    await tx.execute(sql`DELETE FROM email_drafts WHERE account_id=${accountId}`);
    signal.throwIfAborted();
    await tx.execute(sql`
      DELETE FROM email_thread_reads
      WHERE thread_id IN (SELECT id FROM email_threads WHERE account_id=${accountId})
    `);
    signal.throwIfAborted();
    await tx.execute(sql`DELETE FROM email_threads WHERE account_id=${accountId}`);
    signal.throwIfAborted();
    await tx.execute(sql`DELETE FROM email_accounts WHERE id=${accountId}`);
  });
  signal.throwIfAborted();
}
