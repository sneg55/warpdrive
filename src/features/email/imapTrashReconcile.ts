import { sql } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { ok, type Result } from "@/types/result";
import type { ImapSession } from "./provider/imapClient";
import { bareMessageId } from "./provider/imapParse";

export function trashedProviderMessageIds(
  envelopes: readonly { messageId: string | null }[],
): string[] {
  return envelopes
    .map((envelope) => bareMessageId(envelope.messageId ?? undefined))
    .filter((id) => id !== "");
}

async function trashedMessageIds(
  session: ImapSession,
  trashFolder: string,
  signal: AbortSignal,
): Promise<Result<string[], AppError>> {
  const envelopes = await session.fetchEnvelopes(trashFolder, signal);
  signal.throwIfAborted();
  if (!envelopes.ok) return envelopes;
  return ok(trashedProviderMessageIds(envelopes.value));
}

export async function reconcileImapTrash(
  db: Db,
  args: {
    accountId: string;
    session: ImapSession;
    trashFolder: string;
    signal: AbortSignal;
  },
): Promise<Result<{ trashed: number; restored: number }, AppError>> {
  const ids = await trashedMessageIds(args.session, args.trashFolder, args.signal);
  if (!ids.ok) return ids;
  const stamped = await db.execute(sql`
    UPDATE email_threads t SET trashed_at = now()
    WHERE t.account_id = ${args.accountId} AND t.trashed_at IS NULL
      AND EXISTS (
        SELECT 1 FROM email_messages m
        WHERE m.thread_id = t.id AND m.account_id = ${args.accountId}
      )
      AND NOT EXISTS (
        SELECT 1 FROM email_messages m
        WHERE m.thread_id = t.id AND m.account_id = ${args.accountId}
          AND NOT (m.provider_message_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids.value)}::jsonb)))
      )
  `);
  args.signal.throwIfAborted();
  const restored = await db.execute(sql`
    UPDATE email_threads t SET trashed_at = NULL
    WHERE t.account_id = ${args.accountId} AND t.trashed_at IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM email_messages m
        WHERE m.thread_id = t.id AND m.account_id = ${args.accountId}
          AND NOT (m.provider_message_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids.value)}::jsonb)))
      )
  `);
  args.signal.throwIfAborted();
  return ok({ trashed: stamped.rowCount ?? 0, restored: restored.rowCount ?? 0 });
}
