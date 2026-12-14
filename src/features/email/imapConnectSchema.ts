import { z } from "zod";
import {
  IMAP_DEFAULT_IMAPS_PORT,
  IMAP_DEFAULT_SMTPS_PORT,
  IMAP_DEFAULT_STARTTLS_PORT,
  IMAP_DEFAULT_SUBMISSION_PORT,
  IMAP_MAX_HOST_LENGTH,
  IMAP_MAX_PASSWORD_LENGTH,
  IMAP_MAX_USERNAME_LENGTH,
} from "@/constants/email";
import { EMAIL_ACCOUNT_KIND, TEAM_MAILBOX_BACKFILL_CHOICES } from "@/constants/teamMailbox";

function normalizeHost(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.length === 0 || trimmed.length > IMAP_MAX_HOST_LENGTH) return null;
  const candidate = trimmed.includes(":") ? `[${trimmed}]` : trimmed;
  const url = URL.parse(`imaps://${candidate}`);
  if (url === null) return null;
  let host = url.hostname;
  if (host.startsWith("[") && host.endsWith("]")) host = host.slice(1, -1);
  if (host === "" || host.includes("]")) return null;
  return host;
}

const host = z.string().transform((raw, ctx) => {
  const normalized = normalizeHost(raw);
  if (normalized === null) ctx.addIssue({ code: "custom", message: "invalid imap host" });
  return normalized ?? "";
});

const port = z.number().int().min(1).max(65535).optional();
const password = z.string().min(1).max(IMAP_MAX_PASSWORD_LENGTH);
const username = z.string().trim().min(1).max(IMAP_MAX_USERNAME_LENGTH).optional();
const backfillDays = z
  .union([z.literal(0), ...TEAM_MAILBOX_BACKFILL_CHOICES.map((d) => z.literal(d))])
  .default(0);

const smtpPort = z.number().int().min(1).max(65535).optional();

export function defaultSmtpHost(imapHost: string): string {
  return imapHost.startsWith("imap.") ? `smtp.${imapHost.slice(5)}` : imapHost;
}

const connectBase = z.object({
  kind: z.enum(EMAIL_ACCOUNT_KIND),
  host,
  port,
  secure: z.boolean().default(true),
  smtpSecure: z.boolean().optional(),
  smtpHost: host.optional(),
  smtpPort,
  address: z.string().trim().toLowerCase().pipe(z.email()),
  username,
  password,
  allowSelfSigned: z.boolean().default(false),
  displayName: z.string().trim().min(1).max(200).optional(),
  backfillDays,
});

export const imapConnectSchema = connectBase.transform((v) => {
  const smtpSecure = v.smtpSecure ?? v.secure;
  return {
    kind: v.kind,
    host: v.host,
    port: v.port ?? (v.secure ? IMAP_DEFAULT_IMAPS_PORT : IMAP_DEFAULT_STARTTLS_PORT),
    secure: v.secure,
    smtpSecure,
    smtpHost: v.smtpHost ?? defaultSmtpHost(v.host),
    smtpPort: v.smtpPort ?? (smtpSecure ? IMAP_DEFAULT_SMTPS_PORT : IMAP_DEFAULT_SUBMISSION_PORT),
    address: v.address,
    username: v.username ?? v.address,
    password: v.password,
    allowSelfSigned: v.allowSelfSigned,
    displayName: v.kind === "team" ? (v.displayName ?? v.address) : null,
    backfillDays: v.kind === "team" ? v.backfillDays : 0,
  };
});

export type ImapConnectInput = z.infer<typeof imapConnectSchema>;

const reconnectBase = z.object({
  kind: z.enum(EMAIL_ACCOUNT_KIND),
  accountId: z.uuid(),
  host,
  port,
  secure: z.boolean().default(true),
  smtpSecure: z.boolean().optional(),
  smtpHost: host.optional(),
  smtpPort,
  username,
  password,
  allowSelfSigned: z.boolean().default(false),
});

export const imapReconnectSchema = reconnectBase.transform((v) => {
  const smtpSecure = v.smtpSecure ?? v.secure;
  return {
    kind: v.kind,
    accountId: v.accountId,
    host: v.host,
    port: v.port ?? (v.secure ? IMAP_DEFAULT_IMAPS_PORT : IMAP_DEFAULT_STARTTLS_PORT),
    secure: v.secure,
    smtpSecure,
    smtpHost: v.smtpHost ?? defaultSmtpHost(v.host),
    smtpPort: v.smtpPort ?? (smtpSecure ? IMAP_DEFAULT_SMTPS_PORT : IMAP_DEFAULT_SUBMISSION_PORT),
    username: v.username ?? null,
    password: v.password,
    allowSelfSigned: v.allowSelfSigned,
  };
});

export type ImapReconnectInput = z.infer<typeof imapReconnectSchema>;
