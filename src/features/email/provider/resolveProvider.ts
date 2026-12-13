import { sql } from "drizzle-orm";
import { EMAIL_PROVIDER_KIND, IMAP_INBOX_FOLDER } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { err, ok, type Result } from "@/types/result";
import { createGmailClient } from "../gmailClient";
import { makeRefresh } from "../gmailRefresh";
import { ensureAccessToken } from "../tokens";
import { createAgenticClient } from "./agenticClient";
import { decryptAgenticCredentials } from "./agenticCredentials";
import { agenticProvider } from "./agenticProvider";
import { gmailProvider } from "./gmailProvider";
import { decryptImapCredentials } from "./imapCredentials";
import { imapProvider } from "./imapProvider";
import type { MailProvider, MailProviderCapabilities, ProviderKind } from "./types";

interface AccountRow {
  id: string;
  provider: string;
  status: string;
  email_address: string;
  provider_base_url: string | null;
  provider_credentials_enc: Buffer | null;
  provider_capabilities: MailProviderCapabilities | null;
  smtp_host: string | null;
  smtp_port: number | null;
}

export type ProviderFactory = (
  db: Db,
  row: AccountRow,
  signal: AbortSignal,
) => Promise<Result<MailProvider, AppError>>;

function resolveGmail(
  db: Db,
  row: AccountRow,
  signal: AbortSignal,
): Promise<Result<MailProvider, AppError>> {
  return ensureAccessToken(db, { accountId: row.id, deps: { refresh: makeRefresh(signal) } }).then(
    (token) =>
      token.ok ? ok(gmailProvider(createGmailClient(token.value.token))) : err(token.error),
  );
}

function resolveAgentic(row: AccountRow, accountId: string): Result<MailProvider, AppError> {
  if (
    row.status === "disconnected" ||
    row.provider_base_url === null ||
    row.provider_credentials_enc === null
  ) {
    return err(
      new AppError(ERROR_IDS.AINBOX_AUTH_FAILED, "agentic inbox is not connected", { accountId }),
    );
  }
  const credentials = decryptAgenticCredentials(row.provider_credentials_enc);
  if (!credentials.ok) return credentials;
  const client = createAgenticClient({
    baseUrl: row.provider_base_url,
    mailbox: row.email_address,
    ...credentials.value,
  });
  return ok(agenticProvider(client, row.email_address));
}

interface FolderRoles {
  inbox: string;
  sent: string | null;
  trash: string | null;
}

async function imapFolders(db: Db, accountId: string, signal: AbortSignal): Promise<FolderRoles> {
  const rows = await db.execute(
    sql`SELECT folder, role FROM email_account_folder_state WHERE account_id=${accountId}`,
  );
  signal.throwIfAborted();
  const found = rows.rows as { folder: string; role: string | null }[];
  const pick = (role: string): string | null => found.find((f) => f.role === role)?.folder ?? null;
  return {
    inbox: pick("inbox") ?? IMAP_INBOX_FOLDER,
    sent: pick("sent"),
    trash: pick("trash"),
  };
}

function resolveImap(row: AccountRow, folders: FolderRoles): Result<MailProvider, AppError> {
  if (
    row.status === "disconnected" ||
    row.provider_base_url === null ||
    row.provider_credentials_enc === null
  ) {
    return err(
      new AppError(ERROR_IDS.IMAP_CREDENTIALS_INVALID, "imap mailbox is not connected", {
        accountId: row.id,
      }),
    );
  }
  const credentials = decryptImapCredentials(row.provider_credentials_enc);
  if (!credentials.ok) return credentials;
  const smtp =
    row.smtp_host === null || row.smtp_port === null
      ? null
      : {
          host: row.smtp_host,
          port: row.smtp_port,
          secure: credentials.value.smtpSecure ?? row.smtp_port === 465,
        };
  return ok(
    imapProvider({
      host: row.provider_base_url,
      credentials: credentials.value,
      storedCapabilities: row.provider_capabilities,
      smtp,
      folders,
    }),
  );
}

export const providerFactories: Record<ProviderKind, ProviderFactory> = {
  [EMAIL_PROVIDER_KIND.gmail]: resolveGmail,
  [EMAIL_PROVIDER_KIND.agenticInbox]: (_db, row) => Promise.resolve(resolveAgentic(row, row.id)),
  [EMAIL_PROVIDER_KIND.imap]: async (db, row, signal) =>
    resolveImap(row, await imapFolders(db, row.id, signal)),
};

export async function resolveProvider(
  db: Db,
  accountId: string,
  signal: AbortSignal,
): Promise<Result<MailProvider, AppError>> {
  signal.throwIfAborted();
  const rows = await db.execute(sql`SELECT id, provider, status, email_address, provider_base_url,
    provider_credentials_enc, provider_capabilities, smtp_host, smtp_port
    FROM email_accounts WHERE id=${accountId}`);
  signal.throwIfAborted();
  const row = rows.rows[0] as AccountRow | undefined;
  if (row === undefined)
    return err(new AppError(ERROR_IDS.EMAIL_MAILBOX_NOT_FOUND, "no such mailbox", { accountId }));
  if (!(row.provider in providerFactories))
    return err(
      new AppError(ERROR_IDS.EMAIL_PROVIDER_NOT_REGISTERED, "no provider registered", {
        accountId,
        provider: row.provider,
      }),
    );
  return providerFactories[row.provider as ProviderKind](db, row, signal);
}
