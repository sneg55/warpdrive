import { sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { EMAIL_ACCOUNT_KIND } from "@/constants/teamMailbox";
import type { Db } from "@/db/client";
import { reasonDenied } from "@/features/permissions/denial";
import { err, ok, type Result } from "@/types/result";
import {
  assertAddressAvailable,
  assertImapPermitted,
  assertInbox,
  assertPersonalAddress,
  capabilitiesForRoles,
  type ImapEnqueue,
  probeRoles,
  startWork,
  visibleProbeResult,
  writeFolderState,
} from "./imapConnectSupport";
import type { ImapProbeFn } from "./provider/imapClient";
import { probeImapMailbox } from "./provider/imapClient";
import {
  decryptImapCredentials,
  encryptImapCredentials,
  type ImapCredentials,
} from "./provider/imapCredentials";
import { assertTeamMailboxAdmin } from "./teamMailboxConnect";

export type { ImapEnqueue } from "./imapConnectSupport";
export { probeFolderState, visibleProbeResult } from "./imapConnectSupport";

type EmailAccountKind = (typeof EMAIL_ACCOUNT_KIND)[number];

export interface ImapConnectDeps {
  probe: ImapProbeFn;
}

export interface ConnectImapArgs {
  enabled: boolean;
  allowedHosts: readonly string[];
  actorId: string;
  kind: EmailAccountKind;
  host: string;
  port: number;
  secure: boolean;
  smtpSecure?: boolean;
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
  allowedHosts: readonly string[];
  actorId: string;
  kind: EmailAccountKind;
  accountId: string;
  host: string;
  port: number;
  secure: boolean;
  smtpSecure?: boolean;
  smtpHost: string;
  smtpPort: number;
  username: string | null;
  password: string;
  allowSelfSigned: boolean;
}

const defaultDeps: ImapConnectDeps = { probe: probeImapMailbox };

export async function connectImapMailbox(
  db: Db,
  args: ConnectImapArgs,
  enqueue: ImapEnqueue,
  signal: AbortSignal,
  deps: ImapConnectDeps = defaultDeps,
): Promise<Result<{ accountId: string }, AppError>> {
  const permitted = assertImapPermitted(args);
  if (!permitted.ok) return permitted;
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
    smtpSecure: args.smtpSecure ?? args.secure,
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
  const permitted = assertImapPermitted(args);
  if (!permitted.ok) return permitted;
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
    return err(reasonDenied("mailbox_access"));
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
    smtpSecure: args.smtpSecure ?? args.secure,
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
