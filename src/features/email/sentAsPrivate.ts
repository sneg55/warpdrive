import { sql } from "drizzle-orm";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { messageIdsIn } from "./messageIds";
import type { ParsedMessage } from "./mimeParse";

const SEND_TIME_TOLERANCE_MS = 60 * 60_000;

function subjectWords(subject: string | null): string {
  return (subject ?? "").replace(/\s+/g, " ").trim();
}

interface SentEmail {
  id: string;
  account_id: string;
  visibility: string | null;
}

export async function recordSentMessageId(
  tx: DbOrTx,
  attemptId: string,
  header: string | null | undefined,
  signal: AbortSignal,
): Promise<void> {
  const [id] = messageIdsIn(header);
  if (id === undefined) return;
  await tx.execute(sql`
    UPDATE email_send_attempts SET sent_message_id_header = ${id}
    WHERE id = ${attemptId} AND message_id_header <> ${id}
  `);
  signal.throwIfAborted();
}

async function recordGuessedMessageId(
  tx: DbOrTx,
  attemptId: string,
  message: ParsedMessage,
  signal: AbortSignal,
): Promise<void> {
  const [id] = messageIdsIn(message.messageIdHeader);
  if (id === undefined) return;
  await tx.execute(sql`
    UPDATE email_send_attempts SET sent_message_id_header = ${id}
    WHERE id = ${attemptId} AND provider_message_id IS NULL AND sent_message_id_header IS NULL
  `);
  signal.throwIfAborted();
}

async function sentWithProviderId(
  tx: DbOrTx,
  accountId: string,
  message: ParsedMessage,
  signal: AbortSignal,
): Promise<SentEmail | undefined> {
  const found = await tx.execute(sql`
    SELECT id, account_id, payload->>'visibility' AS visibility FROM email_send_attempts
    WHERE account_id = ${accountId} AND provider_message_id = ${message.providerMessageId}
    LIMIT 1
  `);
  signal.throwIfAborted();
  return (found.rows as unknown as SentEmail[])[0];
}

async function privateSendAround(
  tx: DbOrTx,
  message: ParsedMessage,
  signal: AbortSignal,
): Promise<SentEmail | undefined> {
  const sentAt = message.sentAt?.getTime() ?? Date.now();
  const found = await tx.execute(sql`
    SELECT s.id, s.account_id, s.payload->>'visibility' AS visibility,
      s.payload->>'subject' AS subject
    FROM email_send_attempts s JOIN email_accounts a ON a.id = s.account_id
    WHERE a.email_address = ${message.fromEmail}::citext
      AND s.send_started_at >= ${new Date(sentAt - SEND_TIME_TOLERANCE_MS)}
      AND s.send_started_at <= ${new Date(sentAt + SEND_TIME_TOLERANCE_MS)}
      AND s.payload->>'visibility' = 'private'
    ORDER BY s.provider_message_id IS NOT NULL, s.send_started_at, s.id
  `);
  signal.throwIfAborted();
  const subject = subjectWords(message.subject);
  return (found.rows as unknown as (SentEmail & { subject: string | null })[]).find(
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
  const ids = sql.param(messageIdsIn(message.messageIdHeader));
  const sameId = await tx.execute(sql`
    SELECT payload->>'visibility' AS visibility FROM email_send_attempts
    WHERE message_id_header = ANY(${ids}::text[]) OR sent_message_id_header = ANY(${ids}::text[])
  `);
  signal.throwIfAborted();
  const known = sameId.rows as { visibility: string | null }[];
  if (known.length > 0) return known.some((sent) => sent.visibility === "private");

  const sent = await sentWithProviderId(tx, accountId, message, signal);
  if (sent !== undefined) {
    await recordSentMessageId(tx, sent.id, message.messageIdHeader, signal);
    return sent.visibility === "private";
  }
  const guess = await privateSendAround(tx, message, signal);
  if (guess?.account_id === accountId) {
    await recordGuessedMessageId(tx, guess.id, message, signal);
  }
  return guess !== undefined;
}

export async function answersPrivateSend(
  tx: DbOrTx,
  message: ParsedMessage,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const ancestors = messageIdsIn(message.ancestorIdHeaders);
  if (ancestors.length === 0) return false;
  const ids = sql.param(ancestors);
  const found = await tx.execute(sql`
    SELECT 1 FROM email_send_attempts
    WHERE payload->>'visibility' = 'private'
      AND (message_id_header = ANY(${ids}::text[]) OR sent_message_id_header = ANY(${ids}::text[]))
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
