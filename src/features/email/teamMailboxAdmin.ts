import { sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { reasonDenied } from "@/features/permissions/denial";
import { err, ok, type Result } from "@/types/result";
import { decryptImapCredentials } from "./provider/imapCredentials";
import type { ProviderKind } from "./provider/types";
import { assertTeamMailboxAdmin } from "./teamMailboxConnect";

export async function updateTeamMailbox(
  db: Db,
  args: {
    actorId: string;
    accountId: string;
    displayName: string;
    overdueAfterHours: number;
  },
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  const allowed = await assertTeamMailboxAdmin(db, args.actorId, signal);
  if (!allowed.ok) return allowed;
  const rows =
    await db.execute(sql`UPDATE email_accounts SET display_name=${args.displayName}, overdue_after_hours=${args.overdueAfterHours}, updated_at=now()
    WHERE id=${args.accountId} AND kind='team' RETURNING id`);
  signal.throwIfAborted();
  return rows.rows.length > 0
    ? ok(undefined)
    : err(new AppError(ERROR_IDS.GMAIL_THREAD_NOT_FOUND, "team mailbox not found", {}));
}

export interface TeamMailboxSettings {
  id: string;
  email_address: string;
  display_name: string;
  status: string;
  overdue_after_hours: number;
  backfill_status: string | null;
  backfill_error_id: string | null;
  last_error_id: string | null;
  backfill_days: number;
  member_ids: string[];
  provider: ProviderKind;
  provider_base_url: string | null;
  smtp_host: string | null;
  smtp_port: number | null;
  imap_port: number | null;
  imap_secure: boolean | null;
  imap_allow_self_signed: boolean | null;
  smtp_secure: boolean | null;
  folder_roles: { inbox: string | null; sent: string | null; trash: string | null };
}

export async function listTeamMailboxSettings(
  db: Db,
  actorId: string,
  signal: AbortSignal,
): Promise<Result<TeamMailboxSettings[], AppError>> {
  const allowed = await assertTeamMailboxAdmin(db, actorId, signal);
  if (!allowed.ok) return allowed;
  const rows =
    await db.execute(sql`SELECT a.id, a.email_address, COALESCE(a.display_name, a.email_address) AS display_name,
    a.status, a.overdue_after_hours, a.backfill_status, a.backfill_error_id, a.last_error_id, a.backfill_days, a.provider, a.provider_base_url, a.smtp_host, a.smtp_port, a.provider_credentials_enc,
    ARRAY(SELECT am.user_id FROM email_account_members am JOIN users u ON u.id=am.user_id AND u.is_active WHERE am.account_id=a.id) AS member_ids,
    jsonb_build_object(
      'inbox', (SELECT fs.folder FROM email_account_folder_state fs WHERE fs.account_id=a.id AND fs.role='inbox'),
      'sent', (SELECT fs.folder FROM email_account_folder_state fs WHERE fs.account_id=a.id AND fs.role='sent'),
      'trash', (SELECT fs.folder FROM email_account_folder_state fs WHERE fs.account_id=a.id AND fs.role='trash')
    ) AS folder_roles
    FROM email_accounts a WHERE a.kind='team' ORDER BY a.display_name, a.id`);
  signal.throwIfAborted();
  const settings = rows.rows.map((raw) => {
    const row = raw as unknown as TeamMailboxSettings & { provider_credentials_enc: Buffer | null };
    const stored =
      row.provider === "imap" && row.provider_credentials_enc !== null
        ? decryptImapCredentials(row.provider_credentials_enc)
        : null;
    const imap = stored?.ok === true ? stored.value : null;
    const settingsRow = { ...row };
    delete (settingsRow as { provider_credentials_enc?: unknown }).provider_credentials_enc;
    return {
      ...settingsRow,
      imap_port: imap?.port ?? null,
      imap_secure: imap?.secure ?? null,
      imap_allow_self_signed: imap?.allowSelfSigned ?? null,
      smtp_secure: imap?.smtpSecure ?? (row.smtp_port === null ? null : row.smtp_port === 465),
    };
  });
  return ok(settings as unknown as TeamMailboxSettings[]);
}

export async function assertMailboxManager(
  db: Db,
  actorId: string,
  accountId: string,
  signal: AbortSignal,
): Promise<Result<void, AppError>> {
  signal.throwIfAborted();
  const rows = await db.execute(
    sql`SELECT kind, user_id FROM email_accounts WHERE id=${accountId}`,
  );
  signal.throwIfAborted();
  const row = rows.rows[0] as { kind: string; user_id: string | null } | undefined;
  if (row?.kind === "team") return assertTeamMailboxAdmin(db, actorId, signal);
  return row?.user_id === actorId ? ok(undefined) : err(reasonDenied("mailbox_manager"));
}
