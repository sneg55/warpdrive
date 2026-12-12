import { and, eq, notInArray, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { EMAIL_ACCOUNT_KIND } from "@/constants/teamMailbox";
import type { Db } from "@/db/client";
import { emailAccountFolderState } from "@/db/schema";
import { err, ok, type Result } from "@/types/result";
import type { ImapProbe, ImapProbeFn } from "./provider/imapClient";
import { probeImapMailbox } from "./provider/imapClient";
import {
  decryptImapCredentials,
  encryptImapCredentials,
  type ImapCredentials,
} from "./provider/imapCredentials";
import { type ListedImapFolder, resolveImapFolderRoles } from "./provider/imapFolders";
import type { MailProviderCapabilities } from "./provider/types";
import { assertTeamMailboxAdmin } from "./teamMailboxConnect";

type EmailAccountKind = (typeof EMAIL_ACCOUNT_KIND)[number];

export interface ImapConnectDeps {
  probe: ImapProbeFn;
}

export interface ImapEnqueue {
  sync: (accountId: string) => Promise<void>;
  backfill: (accountId: string) => Promise<void>;
}

export interface ConnectImapArgs {
  enabled: boolean;
  actorId: string;
  kind: EmailAccountKind;
  host: string;
  port: number;
  secure: boolean;
  smtpHost: string;
  smtpPort: number;
  address: string;
  username: string;
  password: string;
  allowSelfSigned: boolean;
  displayName: string | null;
  backfillDays: number;
}

export interface ReconnectImapArgs {
  enabled: boolean;
  actorId: string;
  kind: EmailAccountKind;
  accountId: string;
  host: string;
  port: number;
  secure: boolean;
  smtpHost: string;
  smtpPort: number;
  username: string | null;
  password: string;
  allowSelfSigned: boolean;
}

const defaultDeps: ImapConnectDeps = { probe: probeImapMailbox };

function denied(message: string): Result<never, AppError> {
  return err(new AppError(ERROR_IDS.PERM_DENIED, message, {}));
}

function probeListed(probe: ImapProbe): ListedImapFolder[] {
  return probe.folders.map((f) => ({ name: f.path, attributes: f.attributes }));
}

function probeRoles(probe: ImapProbe): { roles: ReturnType<typeof resolveImapFolderRoles> } {
  return { roles: resolveImapFolderRoles(probeListed(probe)) };
}

function assertInbox(probe: ImapProbe): Result<void, AppError> {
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

function capabilitiesForRoles(roles: {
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

async function writeFolderState(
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

async function assertAddressAvailable(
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

async function startWork(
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

async function assertPersonalAddress(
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
  if (user === undefined) return denied("unauthenticated");
  if (user.email.toLowerCase() !== address) {
    return err(
      new AppError(ERROR_IDS.AUTH_LOGIN_REJECTED, "personal mailbox must match your email", {}),
    );
  }
  return ok({ isAdmin: user.is_admin === true });
}

export async function connectImapMailbox(
  db: Db,
  args: ConnectImapArgs,
  enqueue: ImapEnqueue,
  signal: AbortSignal,
  deps: ImapConnectDeps = defaultDeps,
): Promise<Result<{ accountId: string }, AppError>> {
  if (!args.enabled) return denied("imap mailboxes are not enabled");
  const address = args.address.trim().toLowerCase();
  let detailedProbe = true;
  if (args.kind === "team") {
    const allowed = await assertTeamMailboxAdmin(db, args.actorId, signal);
    if (!allowed.ok) return allowed;
  } else {
    const bound = await assertPersonalAddress(db, args.actorId, address, signal);
    if (!bound.ok) return bound;
    detailedProbe = bound.value.isAdmin;
  }
  const available = await assertAddressAvailable(db, args.kind, args.actorId, address, signal);
  if (!available.ok) return available;
  const credentials: ImapCredentials = {
    username: args.username,
    password: args.password,
    allowSelfSigned: args.allowSelfSigned,
    port: args.port,
    secure: args.secure,
  };
  const probed = visibleProbeResult(
    await deps.probe(credentials, args.host, signal),
    detailedProbe,
  );
  if (!probed.ok) return probed;
  const inbox = assertInbox(probed.value);
  if (!inbox.ok) return inbox;
  const { roles } = probeRoles(probed.value);
  const capabilities = capabilitiesForRoles(roles);
  const backfillDays = args.kind === "team" && args.backfillDays > 0 ? args.backfillDays : null;
  const row = await db.transaction(async (tx) => {
    if (args.kind === "team") {
      const inserted = await tx.execute(sql`
        INSERT INTO email_accounts (kind, email_address, display_name, connected_by_user_id, backfill_days,
          provider, provider_base_url, smtp_host, smtp_port,
          provider_credentials_enc, provider_capabilities, status)
        VALUES ('team', ${address}, ${args.displayName}, ${args.actorId}, ${backfillDays},
          'imap', ${args.host}, ${args.smtpHost}, ${args.smtpPort},
          ${encryptImapCredentials(credentials)}, ${JSON.stringify(capabilities)}::jsonb, 'connected')
        ON CONFLICT (email_address) DO NOTHING RETURNING id
      `);
      const account = inserted.rows[0] as { id: string } | undefined;
      if (account === undefined) return undefined;
      await tx.execute(
        sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${account.id}, ${args.actorId}) ON CONFLICT DO NOTHING`,
      );
      await writeFolderState(tx, account.id, probed.value, roles, false);
      return account;
    }
    const inserted = await tx.execute(sql`
      INSERT INTO email_accounts (user_id, email_address, provider, provider_base_url,
        smtp_host, smtp_port, provider_credentials_enc, provider_capabilities, status)
      VALUES (${args.actorId}, ${address}, 'imap', ${args.host},
        ${args.smtpHost}, ${args.smtpPort},
        ${encryptImapCredentials(credentials)}, ${JSON.stringify(capabilities)}::jsonb, 'connected')
      ON CONFLICT (user_id) DO NOTHING RETURNING id
    `);
    const account = inserted.rows[0] as { id: string } | undefined;
    if (account === undefined) return undefined;
    await writeFolderState(tx, account.id, probed.value, roles, false);
    return account;
  });
  signal.throwIfAborted();
  if (row === undefined) {
    return args.kind === "team"
      ? err(
          new AppError(
            ERROR_IDS.GMAIL_TEAM_MAILBOX_PERSONAL_COLLISION,
            "address already in use",
            {},
          ),
        )
      : err(
          new AppError(
            ERROR_IDS.EMAIL_PERSONAL_MAILBOX_EXISTS,
            "personal mailbox already exists",
            {},
          ),
        );
  }
  await startWork(enqueue, row.id, backfillDays !== null);
  return ok({ accountId: row.id });
}

export async function reconnectImapMailbox(
  db: Db,
  args: ReconnectImapArgs,
  enqueue: ImapEnqueue,
  signal: AbortSignal,
  deps: ImapConnectDeps = defaultDeps,
): Promise<Result<{ accountId: string }, AppError>> {
  if (!args.enabled) return denied("imap mailboxes are not enabled");
  const rows = await db.execute(
    sql`SELECT a.kind, a.user_id, a.email_address, a.provider_credentials_enc,
      EXISTS (
        SELECT 1 FROM users u WHERE u.id=${args.actorId} AND u.is_admin AND u.is_active
      ) AS actor_is_admin
    FROM email_accounts a WHERE a.id=${args.accountId} AND a.provider='imap'`,
  );
  signal.throwIfAborted();
  const row = rows.rows[0] as
    | {
        kind: string;
        user_id: string | null;
        email_address: string;
        provider_credentials_enc: Buffer | null;
        actor_is_admin: boolean;
      }
    | undefined;
  if (row === undefined) {
    return err(new AppError(ERROR_IDS.EMAIL_MAILBOX_NOT_FOUND, "imap mailbox not found", {}));
  }
  if (row.kind === "team") {
    const allowed = await assertTeamMailboxAdmin(db, args.actorId, signal);
    if (!allowed.ok) return allowed;
  } else if (row.user_id !== args.actorId) {
    return denied("not allowed to use this mailbox");
  }
  let storedUsername: string | null = null;
  if (row.provider_credentials_enc !== null) {
    const stored = decryptImapCredentials(row.provider_credentials_enc);
    if (!stored.ok) return stored;
    storedUsername = stored.value.username;
  }
  const credentials: ImapCredentials = {
    username: args.username ?? storedUsername ?? row.email_address,
    password: args.password,
    allowSelfSigned: args.allowSelfSigned,
    port: args.port,
    secure: args.secure,
  };
  const probed = visibleProbeResult(
    await deps.probe(credentials, args.host, signal),
    row.kind === "team" || row.actor_is_admin,
  );
  if (!probed.ok) return probed;
  const inbox = assertInbox(probed.value);
  if (!inbox.ok) return inbox;
  const { roles } = probeRoles(probed.value);
  const capabilities = capabilitiesForRoles(roles);
  await db.transaction(async (tx) => {
    await tx.execute(sql`
      UPDATE email_accounts SET provider_base_url=${args.host},
        smtp_host=${args.smtpHost}, smtp_port=${args.smtpPort},
        provider_credentials_enc=${encryptImapCredentials(credentials)},
        provider_capabilities=${JSON.stringify(capabilities)}::jsonb,
        status='connected', last_error_id=NULL, updated_at=now()
      WHERE id=${args.accountId}
    `);
    await writeFolderState(tx, args.accountId, probed.value, roles, true);
  });
  signal.throwIfAborted();
  await startWork(enqueue, args.accountId, false);
  return ok({ accountId: args.accountId });
}
