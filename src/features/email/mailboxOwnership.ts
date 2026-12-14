import { sql } from "drizzle-orm";
import type { EMAIL_ACCOUNT_STATUS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { reasonDenied } from "@/features/permissions/denial";
import { err, ok, type Result } from "@/types/result";
import { canUseMailbox } from "./mailboxAccess";
import { decryptImapCredentials } from "./provider/imapCredentials";
import type { ProviderKind } from "./provider/types";

export async function getActorMailbox(
  db: Db,
  actorId: string,
  signal: AbortSignal,
): Promise<{ id: string; emailAddress: string } | null> {
  signal.throwIfAborted();
  const row = (
    await db.execute(sql`
      SELECT id, email_address, status, last_sync_at, last_error_id, provider, provider_base_url,
        smtp_host, smtp_port, provider_credentials_enc
      FROM email_accounts WHERE user_id=${actorId}
    `)
  ).rows[0] as
    | {
        id: string;
        email_address: string;
        status: MailboxStatus;
        last_sync_at: string | Date | null;
        last_error_id: string | null;
        provider: ProviderKind;
        provider_base_url: string | null;
        smtp_host: string | null;
        smtp_port: number | null;
        provider_credentials_enc: Buffer | null;
      }
    | undefined;
  if (row === undefined) return null;
  return { id: row.id, emailAddress: row.email_address };
}

type MailboxStatus = (typeof EMAIL_ACCOUNT_STATUS)[number];

export interface ActorMailboxStatus {
  id: string;
  emailAddress: string;
  status: MailboxStatus;
  lastSyncAt: Date | null;
  lastErrorId: string | null;
  provider: ProviderKind;
  providerBaseUrl: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  imapPort: number | null;
  imapSecure: boolean | null;
  imapAllowSelfSigned: boolean | null;
  smtpSecure: boolean | null;
}

export async function getActorMailboxStatus(
  db: Db,
  actorId: string,
  signal: AbortSignal,
): Promise<ActorMailboxStatus | null> {
  signal.throwIfAborted();
  const row = (
    await db.execute(sql`
      SELECT id, email_address, status, last_sync_at, last_error_id, provider, provider_base_url,
        smtp_host, smtp_port, provider_credentials_enc
      FROM email_accounts WHERE user_id=${actorId}
    `)
  ).rows[0] as
    | {
        id: string;
        email_address: string;
        status: MailboxStatus;
        last_sync_at: string | Date | null;
        last_error_id: string | null;
        provider: ProviderKind;
        provider_base_url: string | null;
        smtp_host: string | null;
        smtp_port: number | null;
        provider_credentials_enc: Buffer | null;
      }
    | undefined;
  if (row === undefined) return null;
  const lastSyncAt = row.last_sync_at === null ? null : new Date(row.last_sync_at);
  const stored =
    row.provider === "imap" && row.provider_credentials_enc !== null
      ? decryptImapCredentials(row.provider_credentials_enc)
      : null;
  const imap = stored?.ok === true ? stored.value : null;
  return {
    id: row.id,
    emailAddress: row.email_address,
    status: row.status,
    lastSyncAt,
    lastErrorId: row.last_error_id,
    provider: row.provider,
    providerBaseUrl: row.provider_base_url,
    smtpHost: row.smtp_host,
    smtpPort: row.smtp_port,
    imapPort: imap?.port ?? null,
    imapSecure: imap?.secure ?? null,
    imapAllowSelfSigned: imap?.allowSelfSigned ?? null,
    smtpSecure: imap?.smtpSecure ?? (row.smtp_port === null ? null : row.smtp_port === 465),
  };
}

export async function assertMailboxOwner(
  db: Db,
  accountId: string,
  actorId: string,
  signal: AbortSignal,
): Promise<Result<{ emailAddress: string; provider: ProviderKind }, AppError>> {
  signal.throwIfAborted();
  const row = (
    await db.execute(
      sql`SELECT user_id, kind, email_address, provider FROM email_accounts WHERE id=${accountId}`,
    )
  ).rows[0] as
    | { user_id: string | null; kind: string; email_address: string; provider: ProviderKind }
    | undefined;
  signal.throwIfAborted();
  if (row === undefined || !(await canUseMailbox(db, accountId, actorId, signal))) {
    return err(
      row?.kind === "team"
        ? new AppError(
            ERROR_IDS.PERM_TEAM_MAILBOX_MEMBER_REQUIRED,
            "not allowed to use this mailbox",
            {},
          )
        : reasonDenied("mailbox_access"),
    );
  }
  return ok({ emailAddress: row.email_address, provider: row.provider });
}

export async function assertSignatureOwner(
  db: Db,
  signatureId: string,
  actorId: string,
  signal: AbortSignal,
): Promise<Result<{ bodyHtml: string }, AppError>> {
  signal.throwIfAborted();
  const row = (
    await db.execute(sql`SELECT user_id, body_html FROM signatures WHERE id=${signatureId}`)
  ).rows[0] as { user_id: string; body_html: string } | undefined;
  signal.throwIfAborted();
  if (row === undefined || row.user_id !== actorId) {
    return err(
      new AppError(
        ERROR_IDS.PERM_SIGNATURE_DENIED,
        "signature not found or not owned by actor",
        {},
      ),
    );
  }
  return ok({ bodyHtml: row.body_html });
}
