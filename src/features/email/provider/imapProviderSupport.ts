import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, type Result } from "@/types/result";
import type { SmtpSendFn } from "../imapSend";
import type { ImapSession, ImapSessionFn } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";
import type { MailProviderCapabilities, ProviderSendOutcome } from "./types";

export interface ImapFolders {
  inbox: string;
  sent: string | null;
  trash: string | null;
}

export interface ImapProviderConfig {
  host: string;
  credentials: ImapCredentials;
  storedCapabilities: MailProviderCapabilities | null;
  smtp: { host: string; port: number; secure?: boolean } | null;
  folders: ImapFolders;
}

export interface ImapProviderDeps {
  openSession: ImapSessionFn;
  sendSmtp: SmtpSendFn;
}

export function unavailable(what: string): Result<never, AppError> {
  return err(
    new AppError(ERROR_IDS.IMAP_OPERATION_UNAVAILABLE, `${what} is not available for imap`, {}),
  );
}

function classifySmtpFailureKind(error: AppError): "rejected" | "retry_later" | "unknown" {
  if (error.id === ERROR_IDS.IMAP_SEND_REJECTED) return "rejected";
  const code = error.context?.status ?? error.context?.code;
  if (typeof code === "number" && code >= 400 && code < 500) return "retry_later";
  return "unknown";
}

export function smtpFailure(error: AppError): ProviderSendOutcome {
  const kind = classifySmtpFailureKind(error);
  if (kind === "rejected") return { kind: "rejected", error };
  if (kind === "retry_later") return { kind: "retry_later", notBefore: null, error };
  return { kind: "unknown", error };
}

export function withSession<T>(
  config: ImapProviderConfig,
  deps: ImapProviderDeps,
  signal: AbortSignal,
  run: (session: ImapSession) => Promise<Result<T, AppError>>,
): Promise<Result<T, AppError>> {
  return deps.openSession(config.credentials, config.host, signal).then(async (opened) => {
    if (!opened.ok) return opened;
    try {
      return await run(opened.value);
    } finally {
      await opened.value.logout(signal).catch(() => undefined);
    }
  });
}

export async function fallbackIdentityMatches(
  config: ImapProviderConfig,
  deps: ImapProviderDeps,
  folder: string,
  uid: number,
  messageId: string,
  signal: AbortSignal,
): Promise<boolean> {
  const info = await withSession(config, deps, signal, (session) =>
    session.mailboxInfo(folder, signal),
  );
  if (!info.ok) return false;
  return messageId === `${folder}/${String(info.value.uidValidity)}/${uid}`;
}

export function parseMailRef(
  id: string,
): { folder: string; uid: number; uidValidity: string } | null {
  const parts = id.split("/");
  if (parts.length < 3) return null;
  const uid = Number(parts[parts.length - 1]);
  if (!Number.isInteger(uid)) return null;
  return {
    folder: parts.slice(0, parts.length - 2).join("/"),
    uidValidity: parts[parts.length - 2] ?? "0",
    uid,
  };
}

export function attachmentBytes(content: ArrayBuffer | Uint8Array | string): Buffer {
  if (typeof content === "string") return Buffer.from(content, "utf8");
  if (content instanceof Uint8Array) return Buffer.from(content);
  return Buffer.from(new Uint8Array(content));
}

export function toBase64Url(bytes: Buffer): string {
  return bytes.toString("base64url");
}
