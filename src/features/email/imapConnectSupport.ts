import { and, eq, notInArray, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { emailAccountFolderState } from "@/db/schema";
import { isMailHostAllowed } from "@/lib/mailHost";
import { err, ok, type Result } from "@/types/result";
import { type ListedImapFolder, resolveImapFolderRoles } from "./provider/imapFolders";
import type { ImapProbe } from "./provider/imapProtocol";
import type { MailProviderCapabilities } from "./provider/types";

export interface ImapEnqueue {
  sync: (accountId: string) => Promise<void>;
  backfill: (accountId: string) => Promise<void>;
}

function probeListed(probe: ImapProbe): ListedImapFolder[] {
  return probe.folders.map((f) => ({ name: f.path, attributes: f.attributes }));
}

export function probeRoles(probe: ImapProbe): { roles: ReturnType<typeof resolveImapFolderRoles> } {
  return { roles: resolveImapFolderRoles(probeListed(probe)) };
}

export function assertImapPermitted(args: {
  enabled: boolean;
  allowedHosts: readonly string[];
  host: string;
  smtpHost: string;
}): Result<void, AppError> {
  const { host, smtpHost, allowedHosts } = args;
  if (!args.enabled)
    return err(new AppError(ERROR_IDS.IMAP_DISABLED, "imap mailboxes are not enabled", {}));
  return isMailHostAllowed(host, allowedHosts) && isMailHostAllowed(smtpHost, allowedHosts)
    ? ok(undefined)
    : err(
        new AppError(ERROR_IDS.IMAP_HOST_NOT_ALLOWED, "mail host is not in the allow-list", {
          host,
          smtpHost,
        }),
      );
}

export function assertInbox(probe: ImapProbe): Result<void, AppError> {
  const hasInbox = probe.folders.some((f) => f.path === "INBOX");
  return hasInbox
    ? ok(undefined)
    : err(new AppError(ERROR_IDS.IMAP_INBOX_UNAVAILABLE, "mailbox has no INBOX folder", {}));
}

export function visibleProbeResult(
  probed: Result<ImapProbe, AppError>,
  detailed: boolean,
): Result<ImapProbe, AppError> {
  if (probed.ok || detailed) return probed;
  return err(new AppError(ERROR_IDS.IMAP_CONNECTION_FAILED, "imap connection failed", {}));
}

export function capabilitiesForRoles(roles: {
  sent: string | null;
  trash: string | null;
}): MailProviderCapabilities {
  return {
    canTrash: roles.trash !== null,
    maxRecipients: null,
    savesSentCopy: roles.sent !== null,
    idempotentSend: false,
  };
}

function roleFolders(roles: ReturnType<typeof resolveImapFolderRoles>): string[] {
  return [
    roles.inbox,
    ...(roles.sent !== null ? [roles.sent] : []),
    ...(roles.trash !== null ? [roles.trash] : []),
  ];
}

export function probeFolderState(
  probe: { uidValidity: number | null; uidNext: number | null } | undefined,
  stored: { uidvalidity: string; lastUid: string } | undefined,
): { uidvalidity: string; lastUid: string } {
  const uidvalidity = String(probe?.uidValidity ?? 0);
  if (stored !== undefined && stored.uidvalidity === uidvalidity) {
    return { uidvalidity, lastUid: stored.lastUid };
  }
  return { uidvalidity, lastUid: String(Math.max(0, (probe?.uidNext ?? 1) - 1)) };
}

export async function writeFolderState(
  tx: Db,
  accountId: string,
  probe: ImapProbe,
  roles: ReturnType<typeof resolveImapFolderRoles>,
  prune: boolean,
): Promise<void> {
  const now = new Date();
  const stored = await tx
    .select({
      folder: emailAccountFolderState.folder,
      uidvalidity: emailAccountFolderState.uidvalidity,
      lastUid: emailAccountFolderState.lastUid,
    })
    .from(emailAccountFolderState)
    .where(eq(emailAccountFolderState.accountId, accountId));
  const storedByFolder = new Map(stored.map((row) => [row.folder, row]));
  const rows = roleFolders(roles).map((folder) => {
    const found = probe.folders.find((f) => f.path === folder);
    const role: "inbox" | "sent" | "trash" =
      folder === roles.inbox ? "inbox" : folder === roles.sent ? "sent" : "trash";
    const state = probeFolderState(found, storedByFolder.get(folder));
    return {
      accountId,
      folder,
      role,
      uidvalidity: state.uidvalidity,
      lastUid: state.lastUid,
      lastSyncedAt: now,
    };
  });
  await tx
    .insert(emailAccountFolderState)
    .values(rows)
    .onConflictDoUpdate({
      target: [emailAccountFolderState.accountId, emailAccountFolderState.folder],
      set: {
        role: sql`excluded.role`,
        uidvalidity: sql`excluded.uidvalidity`,
        lastUid: sql`excluded.last_uid`,
        lastSyncedAt: sql`excluded.last_synced_at`,
      },
    });
  if (prune) {
    await tx
      .delete(emailAccountFolderState)
      .where(
        and(
          eq(emailAccountFolderState.accountId, accountId),
          notInArray(emailAccountFolderState.folder, roleFolders(roles)),
        ),
      );
  }
}

export async function assertAddressAvailable(
  db: Db,
  kind: "team" | "personal",
  actorId: string,
  address: string,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  if (kind === "personal") {
    const existing = await db.execute(sql`SELECT 1 FROM email_accounts WHERE user_id=${actorId}`);
    signal.throwIfAborted();
    if (existing.rows.length > 0) {
      return err(
        new AppError(
          ERROR_IDS.EMAIL_PERSONAL_MAILBOX_EXISTS,
          "personal mailbox already exists",
          {},
        ),
      );
    }
  }
  const taken = await db.execute(sql`SELECT 1 FROM email_accounts WHERE email_address=${address}`);
  signal.throwIfAborted();
  if (taken.rows.length > 0) {
    return err(
      new AppError(ERROR_IDS.GMAIL_TEAM_MAILBOX_PERSONAL_COLLISION, "address already in use", {}),
    );
  }
  return ok(undefined);
}

export async function startWork(
  enqueue: ImapEnqueue,
  accountId: string,
  backfill: boolean,
): Promise<void> {
  try {
    await enqueue.sync(accountId);
    if (backfill) await enqueue.backfill(accountId);
  } catch (e) {
    console.error("[imap connect] enqueue failed:", e instanceof Error ? e.name : "unknown");
  }
}

export async function assertPersonalAddress(
  db: Db,
  actorId: string,
  address: string,
  signal: AbortSignal,
): Promise<Result<{ isAdmin: boolean }, AppError>> {
  const rows = await db.execute(
    sql`SELECT email, is_admin FROM users WHERE id=${actorId} AND is_active`,
  );
  signal.throwIfAborted();
  const user = rows.rows[0] as { email: string; is_admin: boolean } | undefined;
  if (user === undefined)
    return err(new AppError(ERROR_IDS.AUTH_SESSION_DEAD, "unauthenticated", {}));
  if (user.email.toLowerCase() !== address) {
    return err(
      new AppError(ERROR_IDS.AUTH_LOGIN_REJECTED, "personal mailbox must match your email", {}),
    );
  }
  return ok({ isAdmin: user.is_admin === true });
}
