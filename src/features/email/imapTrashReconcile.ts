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

export async function survivingMessageIds(
  session: ImapSession,
  folders: readonly { folder: string; lastUid: number }[],
  signal: AbortSignal,
): Promise<Result<string[], AppError>> {
  const ids = new Set<string>();
  for (const { folder, lastUid } of folders) {
    if (lastUid < 1) continue;
    const envelopes = await session.fetchEnvelopes(folder, { from: 1, to: lastUid }, signal);
    signal.throwIfAborted();
    if (!envelopes.ok) return envelopes;
    for (const envelope of envelopes.value) {
      const id = bareMessageId(envelope.messageId ?? undefined);
      if (id !== "") ids.add(id);
    }
  }
  return ok([...ids]);
}

async function trashedMessageIds(
  session: ImapSession,
  trashFolder: string,
  signal: AbortSignal,
): Promise<Result<string[], AppError>> {
  const envelopes = await session.fetchEnvelopes(trashFolder, null, signal);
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
    survivingFolders: readonly { folder: string; lastUid: number }[];
    signal: AbortSignal;
  },
): Promise<Result<{ trashed: number; restored: number }, AppError>> {
  const ids = await trashedMessageIds(args.session, args.trashFolder, args.signal);
  if (!ids.ok) return ids;
  const survivingFolders = [
    ...new Map(
      args.survivingFolders
        .filter((folder) => folder.folder !== args.trashFolder)
        .map((folder) => [folder.folder, folder.lastUid] as const),
    ).entries(),
  ].map(([folder, lastUid]) => ({ folder, lastUid }));
  const surviving = await survivingMessageIds(args.session, survivingFolders, args.signal);
  if (!surviving.ok) return surviving;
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
          AND m.provider_message_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(surviving.value)}::jsonb))
      )
  `);
  args.signal.throwIfAborted();
  return ok({ trashed: stamped.rowCount ?? 0, restored: restored.rowCount ?? 0 });
}
