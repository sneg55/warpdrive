import { sql } from "drizzle-orm";
import { IMAP_BACKFILL_PAGE_SIZE } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { MILLISECONDS_PER_DAY } from "@/constants/teamMailbox";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import { applyParsedMessages } from "./applyMessages";
import { recordBackfillFailure } from "./backfillFailure";
import type { ParsedMessage } from "./mimeParse";
import { type ImapSession, type ImapSessionFn, openImapSession } from "./provider/imapClient";
import type { ImapCredentials } from "./provider/imapCredentials";
import { tryParseImapSource } from "./provider/imapParse";
import type { ImapFolders } from "./provider/imapProvider";

export interface ImapBackfillDeps {
  openSession: ImapSessionFn;
}

const defaultDeps: ImapBackfillDeps = { openSession: openImapSession };

export interface ImapBackfillArgs {
  accountId: string;
  credentials: ImapCredentials;
  host: string;
  folders: ImapFolders;
  sinceDays: number;
  signal: AbortSignal;
}

interface BackfillAccount {
  backfill_page_token: string | null;
  backfill_started_at: Date;
  email_address: string;
}

interface FolderRow {
  uidvalidity: string;
}

async function startRun(
  db: Db,
  accountId: string,
  signal: AbortSignal,
): Promise<BackfillAccount | null> {
  const rows = await db.execute(sql`
    UPDATE email_accounts
    SET backfill_status='running', backfill_error_id=NULL,
        backfill_started_at=COALESCE(backfill_started_at, now())
    WHERE id=${accountId} AND kind='team' AND status<>'disconnected'
    RETURNING backfill_page_token, backfill_started_at, email_address
  `);
  signal.throwIfAborted();
  const row = rows.rows[0] as
    | { backfill_page_token: string | null; backfill_started_at: Date; email_address: string }
    | undefined;
  return row ?? null;
}

async function inboxFolderRow(
  db: Db,
  accountId: string,
  signal: AbortSignal,
): Promise<FolderRow | null> {
  const rows = await db.execute(sql`
    SELECT uidvalidity FROM email_account_folder_state
    WHERE account_id=${accountId} AND role='inbox'
  `);
  signal.throwIfAborted();
  return (rows.rows[0] as FolderRow | undefined) ?? null;
}

function directionFor(fromEmail: string, mailbox: string): "inbound" | "outbound" {
  return fromEmail.toLowerCase() === mailbox.toLowerCase() ? "outbound" : "inbound";
}

async function parsePage(
  box: string,
  uidvalidity: string,
  messages: readonly { uid: number; source: Buffer }[],
  mailbox: string,
  signal: AbortSignal,
): Promise<ParsedMessage[]> {
  const parsed: ParsedMessage[] = [];
  for (const message of messages) {
    const one = await tryParseImapSource(
      {
        folder: box,
        uidValidity: uidvalidity,
        uid: message.uid,
        source: message.source,
      },
      signal,
    );
    if (one !== null) parsed.push({ ...one, direction: directionFor(one.fromEmail, mailbox) });
  }
  return parsed;
}

async function finish(
  db: Db,
  accountId: string,
  token: string | null,
  done: boolean,
  signal: AbortSignal,
): Promise<void> {
  await db.execute(sql`
    UPDATE email_accounts
    SET backfill_page_token=${token}, backfill_status=${done ? "done" : "running"},
        backfill_error_id=NULL
    WHERE id=${accountId}
  `);
  signal.throwIfAborted();
}

async function resetFolderAnchors(
  db: Db,
  args: ImapBackfillArgs,
  uidvalidity: string,
  uidNext: number,
): Promise<void> {
  await db.execute(sql`
    UPDATE email_account_folder_state
    SET uidvalidity=${uidvalidity}, last_uid=${String(Math.max(0, uidNext - 1))}
    WHERE account_id=${args.accountId} AND role='inbox'
  `);
  args.signal.throwIfAborted();
}

async function pageOf(
  session: ImapSession,
  args: ImapBackfillArgs,
  cutoff: Date,
  token: string | null,
): Promise<Result<number[], AppError>> {
  const found = await session.searchSince(args.folders.inbox, cutoff, args.signal);
  args.signal.throwIfAborted();
  if (!found.ok) return found;
  const ceiling = token === null ? Number.POSITIVE_INFINITY : Number(token);
  const candidates = found.value
    .filter((uid) => uid <= ceiling)
    .sort((a, b) => b - a)
    .slice(0, IMAP_BACKFILL_PAGE_SIZE);
  return ok(candidates);
}

async function runBackfill(
  db: Db,
  args: ImapBackfillArgs,
  deps: ImapBackfillDeps,
  account: BackfillAccount,
): Promise<Result<{ done: boolean }, AppError>> {
  const folderRow = await inboxFolderRow(db, args.accountId, args.signal);
  if (folderRow === null) {
    return err(
      new AppError(ERROR_IDS.IMAP_FOLDER_MISSING, "inbox folder state is missing", {
        accountId: args.accountId,
      }),
    );
  }
  const opened = await deps.openSession(args.credentials, args.host, args.signal);
  if (!opened.ok) return opened;
  const session = opened.value;
  try {
    const info = await session.mailboxInfo(args.folders.inbox, args.signal);
    if (!info.ok) return info;
    const uidvalidity = String(info.value.uidValidity);
    const reset = folderRow.uidvalidity !== uidvalidity;
    const token = reset ? null : account.backfill_page_token;
    if (reset) await resetFolderAnchors(db, args, uidvalidity, info.value.uidNext);
    const cutoff = new Date(
      new Date(account.backfill_started_at).getTime() - args.sinceDays * MILLISECONDS_PER_DAY,
    );
    const page = await pageOf(session, args, cutoff, token);
    if (!page.ok) return page;
    if (page.value.length === 0) {
      await finish(db, args.accountId, null, true, args.signal);
      return ok({ done: true });
    }
    const fetched = await session.fetchUids(args.folders.inbox, page.value, args.signal);
    if (!fetched.ok) return fetched;
    const parsed = await parsePage(
      args.folders.inbox,
      uidvalidity,
      fetched.value,
      account.email_address,
      args.signal,
    );
    const applied = await applyParsedMessages(
      {
        db,
        accountId: args.accountId,
        importedAt: new Date(account.backfill_started_at),
        signal: args.signal,
      },
      parsed,
    );
    if (!applied.ok) return applied;
    const lowest = page.value[page.value.length - 1] ?? 0;
    const done = lowest <= 1;
    await finish(db, args.accountId, done ? null : String(lowest - 1), done, args.signal);
    return ok({ done });
  } finally {
    await session.logout(args.signal).catch(() => undefined);
  }
}

export async function backfillImapMailbox(
  db: Db,
  args: ImapBackfillArgs,
  deps: ImapBackfillDeps = defaultDeps,
): Promise<Result<{ done: boolean }, AppError>> {
  args.signal.throwIfAborted();
  const account = await startRun(db, args.accountId, args.signal);
  if (account === null) return ok({ done: true });
  const result = await runBackfill(db, args, deps, account);
  if (!result.ok) {
    return recordBackfillFailure(db, args.accountId, result, args.signal);
  }
  return result;
}
