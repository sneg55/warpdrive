import { AuthenticationFailure, ImapFlow, type ImapFlowOptions, type ListResponse } from "imapflow";
import { IMAP_CONNECT_TIMEOUT_MS, IMAP_SOCKET_TIMEOUT_MS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import type { ImapCredentials } from "./imapCredentials";
import { type ListedImapFolder, resolveImapFolderRoles } from "./imapFolders";

export interface ImapFolderProbe {
  path: string;
  attributes: readonly string[];
  uidValidity: number | null;
  uidNext: number | null;
}

export interface ImapProbe {
  folders: ImapFolderProbe[];
}

export type ImapProbeFn = (
  credentials: ImapCredentials,
  host: string,
  signal: AbortSignal,
) => Promise<Result<ImapProbe, AppError>>;

export interface ImapMailboxInfo {
  uidValidity: bigint;
  uidNext: number;
}

export interface ImapFetchedMessage {
  uid: number;
  source: Buffer;
}

export interface ImapUidRange {
  from: number;
  to: number;
}

export interface ImapSession {
  supportsMove: boolean;
  supportsUidPlus: boolean;
  mailboxInfo(folder: string, signal: AbortSignal): Promise<Result<ImapMailboxInfo, AppError>>;
  fetchSince(
    folder: string,
    afterUid: number,
    limit: number,
    signal: AbortSignal,
  ): Promise<Result<ImapFetchedMessage[], AppError>>;
  fetchOne(
    folder: string,
    uid: number,
    signal: AbortSignal,
  ): Promise<Result<ImapFetchedMessage | null, AppError>>;
  fetchEnvelopes(
    folder: string,
    range: ImapUidRange | null,
    signal: AbortSignal,
  ): Promise<Result<{ uid: number; messageId: string | null }[], AppError>>;
  searchSince(
    folder: string,
    since: Date,
    signal: AbortSignal,
  ): Promise<Result<number[], AppError>>;
  searchSinceRange(
    folder: string,
    since: Date,
    lowUid: number,
    highUid: number,
    signal: AbortSignal,
  ): Promise<Result<number[], AppError>>;
  fetchUids(
    folder: string,
    uids: readonly number[],
    signal: AbortSignal,
  ): Promise<Result<ImapFetchedMessage[], AppError>>;
  searchByMessageId(
    folder: string,
    messageIdHeader: string,
    signal: AbortSignal,
  ): Promise<Result<number[], AppError>>;
  searchByThread(
    folder: string,
    rootMessageId: string,
    signal: AbortSignal,
  ): Promise<Result<number[], AppError>>;
  append(folder: string, source: Buffer, signal: AbortSignal): Promise<Result<void, AppError>>;
  moveTo(
    folder: string,
    uids: number[],
    target: string,
    signal: AbortSignal,
  ): Promise<Result<void, AppError>>;
  copyTo(
    folder: string,
    uids: number[],
    target: string,
    signal: AbortSignal,
  ): Promise<Result<void, AppError>>;
  addFlags(
    folder: string,
    uids: number[],
    flags: string[],
    signal: AbortSignal,
  ): Promise<Result<void, AppError>>;
  expunge(folder: string, uids: number[], signal: AbortSignal): Promise<Result<void, AppError>>;
  logout(signal: AbortSignal): Promise<void>;
}

export type ImapSessionFn = (
  credentials: ImapCredentials,
  host: string,
  signal: AbortSignal,
) => Promise<Result<ImapSession, AppError>>;

function errorCode(e: unknown): string | undefined {
  return typeof e === "object" && e !== null && "code" in e && typeof e.code === "string"
    ? e.code
    : undefined;
}

const CERTIFICATE_CODES = new Set([
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "CERT_HAS_EXPIRED",
  "ERR_TLS_CERT_SIGNATURE_ALGORITHM_UNSUPPORTED",
  "ERR_SSL_WRONG_VERSION_NUMBER",
]);

function hasTlsFailedFlag(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { tlsFailed?: unknown }).tlsFailed === true;
}

function isStartTlsUnavailable(e: unknown): boolean {
  return hasTlsFailedFlag(e) && errorCode(e) === undefined;
}

function isCertificateFailure(e: unknown): boolean {
  if (hasTlsFailedFlag(e)) {
    return true;
  }
  const code = errorCode(e);
  return code !== undefined && CERTIFICATE_CODES.has(code);
}

export function classifyImapError(e: unknown): AppError {
  if (isStartTlsUnavailable(e)) {
    return new AppError(
      ERROR_IDS.IMAP_STARTTLS_UNAVAILABLE,
      "the server does not offer STARTTLS",
      {},
    );
  }
  if (isCertificateFailure(e)) {
    return new AppError(
      ERROR_IDS.IMAP_CERTIFICATE_REJECTED,
      "the server certificate was rejected",
      { code: errorCode(e) },
    );
  }
  if (
    e instanceof AuthenticationFailure ||
    (typeof e === "object" &&
      e !== null &&
      (e as { authenticationFailed?: unknown }).authenticationFailed === true)
  ) {
    return new AppError(ERROR_IDS.IMAP_LOGIN_FAILED, "imap login failed", { code: errorCode(e) });
  }
  return new AppError(ERROR_IDS.IMAP_CONNECTION_FAILED, "imap connection failed", {
    code: errorCode(e),
  });
}

function toListed(folders: readonly ListResponse[]): ListedImapFolder[] {
  return folders.map((folder) => ({ name: folder.path, attributes: [...folder.flags] }));
}

export function imapConnectionOptions(credentials: ImapCredentials, host: string): ImapFlowOptions {
  return {
    host,
    port: credentials.port,
    secure: credentials.secure,
    doSTARTTLS: credentials.secure ? undefined : true,
    auth: { user: credentials.username, pass: credentials.password },
    tls: credentials.allowSelfSigned ? { rejectUnauthorized: false } : undefined,
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: IMAP_CONNECT_TIMEOUT_MS,
    socketTimeout: IMAP_SOCKET_TIMEOUT_MS,
  };
}

export type ImapClientFactory = (options: ImapFlowOptions) => ImapFlow;

function reportImapClientError(error: unknown): void {
  console.error("[imap] connection error", { code: errorCode(error) });
}

export function connectClient(
  credentials: ImapCredentials,
  host: string,
  create: ImapClientFactory = (options) => new ImapFlow(options),
): ImapFlow {
  const client = create(imapConnectionOptions(credentials, host));
  client.on("error", reportImapClientError);
  return client;
}

export function guard(signal: AbortSignal, e: unknown): AppError {
  if (signal.aborted) throw e;
  return classifyImapError(e);
}

export type ImapProbeClient = Pick<ImapFlow, "connect" | "list" | "status" | "logout" | "close">;

export type ImapProbeClientFactory = (
  credentials: ImapCredentials,
  host: string,
) => ImapProbeClient;

export function makeImapProbe(clientFor: ImapProbeClientFactory): ImapProbeFn {
  return async (credentials, host, signal) => {
    const client = clientFor(credentials, host);
    const onAbort = () => {
      client.close();
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      await client.connect();
      signal.throwIfAborted();
      const listed = toListed(await client.list());
      signal.throwIfAborted();
      const roles = resolveImapFolderRoles(listed);
      const probes: ImapFolderProbe[] = listed.map((folder) => ({
        path: folder.name,
        attributes: folder.attributes,
        uidValidity: null,
        uidNext: null,
      }));
      for (const anchor of [roles.inbox, roles.sent, roles.trash]) {
        if (anchor === null) continue;
        const status = await client.status(anchor, { uidValidity: true, uidNext: true });
        signal.throwIfAborted();
        if (status === false || status.uidValidity === undefined || status.uidNext === undefined) {
          return err(
            new AppError(ERROR_IDS.IMAP_CONNECTION_FAILED, "imap status unavailable", {
              folder: anchor,
            }),
          );
        }
        const probe = probes.find((f) => f.path === anchor);
        if (probe !== undefined) {
          probe.uidValidity = Number(status.uidValidity);
          probe.uidNext = status.uidNext;
        }
      }
      return ok({ folders: probes });
    } catch (e) {
      return err(guard(signal, e));
    } finally {
      signal.removeEventListener("abort", onAbort);
      await client.logout().catch(() => client.close());
    }
  };
}

export const probeImapMailbox: ImapProbeFn = makeImapProbe(connectClient);
