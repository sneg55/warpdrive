import { sql } from "drizzle-orm";
import { IMAP_INBOX_FOLDER, IMAP_SYNC_BATCH_SIZE, IMAP_SYNC_MAX_BATCHES } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import { applyParsedMessages } from "./applyMessages";
import type { ParsedMessage } from "./mimeParse";
import { type ImapSession, type ImapSessionFn, openImapSession } from "./provider/imapClient";
import type { ImapCredentials } from "./provider/imapCredentials";
import { parseImapSource } from "./provider/imapParse";

export interface ImapSyncDeps {
  openSession: ImapSessionFn;
}

const defaultDeps: ImapSyncDeps = { openSession: openImapSession };

export interface ImapSyncArgs {
  accountId: string;
  credentials: ImapCredentials;
  host: string;
  signal: AbortSignal;
}

interface FolderStateRow {
  folder: string;
  uidvalidity: string;
  last_uid: string;
}

async function accountStatus(
  db: Db,
  accountId: string,
  signal: AbortSignal,
): Promise<Result<{ status: string }, AppError>> {
  const rows = await db.execute(sql`SELECT status FROM email_accounts WHERE id=${accountId}`);
  signal.throwIfAborted();
  const row = rows.rows[0] as { status: string } | undefined;
  if (row === undefined) {
    return err(new AppError(ERROR_IDS.EMAIL_MAILBOX_NOT_FOUND, "no such mailbox", { accountId }));
  }
  return ok(row);
}

async function inboxFolderStates(
  db: Db,
  accountId: string,
  signal: AbortSignal,
): Promise<FolderStateRow[]> {
  const rows = await db.execute(
    sql`SELECT folder, uidvalidity, last_uid FROM email_account_folder_state
        WHERE account_id=${accountId} AND role='inbox'`,
  );
  signal.throwIfAborted();
  return rows.rows as unknown as FolderStateRow[];
}

async function saveFolderState(
  db: Db,
  accountId: string,
  folder: string,
  uidvalidity: string,
  lastUid: string,
  signal: AbortSignal,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid, last_synced_at)
    VALUES (${accountId}, ${folder}, 'inbox', ${uidvalidity}, ${lastUid}, now())
    ON CONFLICT (account_id, folder) DO UPDATE SET
      role='inbox', uidvalidity=${uidvalidity}, last_uid=${lastUid}, last_synced_at=now()
  `);
  signal.throwIfAborted();
}

async function syncOneFolder(
  db: Db,
  args: ImapSyncArgs,
  session: ImapSession,
  folder: string,
  state: FolderStateRow | undefined,
): Promise<Result<number, AppError>> {
  const info = await session.mailboxInfo(folder, args.signal);
  if (!info.ok) return info;
  const uidvalidity = String(info.value.uidValidity);
  if (state === undefined) {
    await saveFolderState(
      db,
      args.accountId,
      folder,
      uidvalidity,
      String(Math.max(0, info.value.uidNext - 1)),
      args.signal,
    );
    return ok(0);
  }
  let afterUid = state.uidvalidity === uidvalidity ? Number(state.last_uid) : 0;
  let applied = 0;
  for (let batch = 0; batch < IMAP_SYNC_MAX_BATCHES; batch++) {
    const page = await session.fetchSince(folder, afterUid, IMAP_SYNC_BATCH_SIZE, args.signal);
    if (!page.ok) return page;
    if (page.value.length === 0) break;
    const parsed: ParsedMessage[] = [];
    for (const message of page.value) {
      parsed.push(
        await parseImapSource({
          folder,
          uidValidity: uidvalidity,
          uid: message.uid,
          source: message.source,
        }),
      );
    }
    const done = await applyParsedMessages(
      { db, accountId: args.accountId, signal: args.signal },
      parsed,
    );
    if (!done.ok) return done;
    applied += done.value;
    afterUid = page.value[page.value.length - 1]?.uid ?? afterUid;
    await saveFolderState(db, args.accountId, folder, uidvalidity, String(afterUid), args.signal);
  }
  return ok(applied);
}

export async function syncImapMailbox(
  db: Db,
  args: ImapSyncArgs,
  deps: ImapSyncDeps = defaultDeps,
): Promise<Result<{ applied: number }, AppError>> {
  args.signal.throwIfAborted();
  const account = await accountStatus(db, args.accountId, args.signal);
  if (!account.ok) return account;
  if (account.value.status === "disconnected") return ok({ applied: 0 });

  const opened = await deps.openSession(args.credentials, args.host, args.signal);
  if (!opened.ok) return opened;
  const session = opened.value;
  try {
    const states = await inboxFolderStates(db, args.accountId, args.signal);
    const folders = states.length > 0 ? states.map((s) => s.folder) : [IMAP_INBOX_FOLDER];
    let applied = 0;
    for (const folder of folders) {
      const state = states.find((s) => s.folder === folder);
      const result = await syncOneFolder(db, args, session, folder, state);
      if (!result.ok) return result;
      applied += result.value;
    }
    await db.execute(sql`
      UPDATE email_accounts SET last_sync_at=now(), last_error_id=NULL WHERE id=${args.accountId}
    `);
    args.signal.throwIfAborted();
    return ok({ applied });
  } finally {
    await session.logout(args.signal).catch(() => undefined);
  }
}
