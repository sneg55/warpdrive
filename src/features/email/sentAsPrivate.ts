import { sql } from "drizzle-orm";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { messageIdsIn } from "./messageIds";
import type { ParsedMessage } from "./mimeParse";

const SEND_TIME_TOLERANCE_MS = 60 * 60_000;

function subjectWords(subject: string | null): string {
  return (subject ?? "").replace(/\s+/g, " ").trim();
}

async function matchesPrivateSend(
  tx: DbOrTx,
  accountId: string,
  message: ParsedMessage,
  signal: AbortSignal,
): Promise<boolean> {
  const recorded = await tx.execute(sql`
    SELECT 1 FROM email_send_attempts
    WHERE account_id = ${accountId} AND provider_message_id = ${message.providerMessageId}
      AND payload->>'visibility' = 'private'
    LIMIT 1
  `);
  signal.throwIfAborted();
  if (recorded.rows.length > 0) return true;

  const sentAt = message.sentAt?.getTime() ?? Date.now();
  const sentAround = await tx.execute(sql`
    SELECT s.payload->>'subject' AS subject
    FROM email_send_attempts s JOIN email_accounts a ON a.id = s.account_id
    WHERE a.email_address = ${message.fromEmail}::citext
      AND s.send_started_at >= ${new Date(sentAt - SEND_TIME_TOLERANCE_MS)}
      AND s.send_started_at <= ${new Date(sentAt + SEND_TIME_TOLERANCE_MS)}
      AND s.payload->>'visibility' = 'private'
  `);
  signal.throwIfAborted();
  const subject = subjectWords(message.subject);
  return (sentAround.rows as { subject: string | null }[]).some(
    (sent) => subjectWords(sent.subject) === subject,
  );
}

export async function sentAsPrivate(
  tx: DbOrTx,
  accountId: string,
  message: ParsedMessage,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const ids = messageIdsIn(message.messageIdHeader);
  const sameId = await tx.execute(sql`
    SELECT payload->>'visibility' AS visibility FROM email_send_attempts
    WHERE message_id_header = ANY(${sql.param(ids)}::text[])
  `);
  signal.throwIfAborted();
  const found = sameId.rows as { visibility: string | null }[];
  if (found.length > 0) return found.some((sent) => sent.visibility === "private");
  return matchesPrivateSend(tx, accountId, message, signal);
}

export async function answersPrivateSend(
  tx: DbOrTx,
  message: ParsedMessage,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const ancestors = messageIdsIn(message.ancestorIdHeaders);
  if (ancestors.length === 0) return false;
  const found = await tx.execute(sql`
    SELECT 1 FROM email_send_attempts
    WHERE payload->>'visibility' = 'private'
      AND message_id_header = ANY(${sql.param(ancestors)}::text[])
    LIMIT 1
  `);
  signal.throwIfAborted();
  return found.rows.length > 0;
}

export async function keepPrivateSendPrivate(
  tx: DbOrTx,
  a: { threadId: string; inserted: boolean; isPrivateSend: boolean },
  signal: AbortSignal,
): Promise<void> {
  if (!a.inserted || !a.isPrivateSend) return;
  await tx.execute(sql`UPDATE email_threads SET visibility='private' WHERE id=${a.threadId}`);
  signal.throwIfAborted();
}
