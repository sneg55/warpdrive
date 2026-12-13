import { sql } from "drizzle-orm";
import { IMAP_INBOX_FOLDER, IMAP_SYNC_BATCH_SIZE, IMAP_SYNC_MAX_BATCHES } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import { applyParsedMessages } from "./applyMessages";
import { reconcileImapTrash } from "./imapTrashReconcile";
import type { ParsedMessage } from "./mimeParse";
import {
  type ImapFetchedMessage,
  type ImapSession,
  type ImapSessionFn,
  openImapSession,
} from "./provider/imapClient";
import type { ImapCredentials } from "./provider/imapCredentials";
import { tryParseImapSource } from "./provider/imapParse";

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
  role: string | null;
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
    sql`SELECT folder, role, uidvalidity, last_uid FROM email_account_folder_state
        WHERE account_id=${accountId} AND role IN ('inbox','sent')`,
  );
  signal.throwIfAborted();
  return rows.rows as unknown as FolderStateRow[];
}

async function trashFolder(db: Db, accountId: string, signal: AbortSignal): Promise<string | null> {
  const rows = await db.execute(
    sql`SELECT folder FROM email_account_folder_state WHERE account_id=${accountId} AND role='trash'`,
  );
  signal.throwIfAborted();
  return (rows.rows[0] as { folder: string } | undefined)?.folder ?? null;
}

async function saveFolderState(
  db: Db,
  accountId: string,
  scope: BatchScope,
  lastUid: string,
): Promise<void> {
  await db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid, last_synced_at)
    VALUES (${accountId}, ${scope.folder}, ${scope.role}, ${scope.uidvalidity}, ${lastUid}, now())
    ON CONFLICT (account_id, folder) DO UPDATE SET
      role=COALESCE(email_account_folder_state.role, ${scope.role}),
      uidvalidity=${scope.uidvalidity}, last_uid=${lastUid}, last_synced_at=now()
  `);
}

interface BatchScope {
  folder: string;
  uidvalidity: string;
  role: "inbox" | "sent";
}

async function applyBatch(
  db: Db,
  args: ImapSyncArgs,
  page: readonly ImapFetchedMessage[],
  scope: BatchScope,
): Promise<Result<number, AppError>> {
  const parsed: ParsedMessage[] = [];
  for (const message of page) {
    const one = await tryParseImapSource(
      {
        folder: scope.folder,
        uidValidity: scope.uidvalidity,
        uid: message.uid,
        source: message.source,
        direction: scope.role === "sent" ? "outbound" : "inbound",
      },
      args.signal,
    );
    if (one !== null) parsed.push(one);
  }
  return applyParsedMessages({ db, accountId: args.accountId, signal: args.signal }, parsed);
}

async function anchorFolder(
  db: Db,
  args: ImapSyncArgs,
  scope: BatchScope,
  uidNext: number,
): Promise<Result<number, AppError>> {
  await saveFolderState(db, args.accountId, scope, String(Math.max(0, uidNext - 1)));
  return ok(0);
}

export function nextSyncCursor(args: {
  afterUid: number;
  page: readonly { uid: number }[];
  uidNext: number;
  limit: number;
}): number | null {
  const last = args.page[args.page.length - 1];
  if (last !== undefined) return last.uid;
  const lastPossible = Math.max(args.afterUid, args.uidNext - 1);
  if (args.afterUid >= lastPossible) return null;
  return Math.min(args.afterUid + args.limit, lastPossible);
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
  const role: "inbox" | "sent" = state?.role === "sent" ? "sent" : "inbox";
  const scope: BatchScope = { folder, uidvalidity, role };
  if (state === undefined) return anchorFolder(db, args, scope, info.value.uidNext);
  let afterUid = state.uidvalidity === uidvalidity ? Number(state.last_uid) : 0;
  let applied = 0;
  for (let batch = 0; batch < IMAP_SYNC_MAX_BATCHES; batch++) {
    const page = await session.fetchSince(folder, afterUid, IMAP_SYNC_BATCH_SIZE, args.signal);
    if (!page.ok) return page;
    const cursor = nextSyncCursor({
      afterUid,
      page: page.value,
      uidNext: info.value.uidNext,
      limit: IMAP_SYNC_BATCH_SIZE,
    });
    if (cursor === null) return ok(applied);
    if (page.value.length > 0) {
      const done = await applyBatch(db, args, page.value, scope);
      if (!done.ok) return done;
      applied += done.value;
    }
    afterUid = cursor;
    await saveFolderState(db, args.accountId, scope, String(afterUid));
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
    const trash = await trashFolder(db, args.accountId, args.signal);
    if (trash !== null) {
      const refreshedStates = await inboxFolderStates(db, args.accountId, args.signal);
      const reconciled = await reconcileImapTrash(db, {
        accountId: args.accountId,
        session,
        trashFolder: trash,
        survivingFolders: refreshedStates.map((state) => ({
          folder: state.folder,
          lastUid: Number(state.last_uid),
        })),
        signal: args.signal,
      });
      if (!reconciled.ok) return reconciled;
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
