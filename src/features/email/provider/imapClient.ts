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
    signal: AbortSignal,
  ): Promise<Result<{ uid: number; messageId: string | null }[], AppError>>;
  searchSince(
    folder: string,
    since: Date,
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

function isCertificateFailure(e: unknown): boolean {
  if (typeof e === "object" && e !== null && (e as { tlsFailed?: unknown }).tlsFailed === true) {
    return true;
  }
  const code = errorCode(e);
  return code !== undefined && CERTIFICATE_CODES.has(code);
}

export function classifyImapError(e: unknown): AppError {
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

function commandNotConfirmed(
  command: string,
  context: Record<string, unknown>,
): Result<never, AppError> {
  return err(
    new AppError(ERROR_IDS.IMAP_TRASH_FAILED, `imap ${command} was not confirmed`, context),
  );
}

function guard(signal: AbortSignal, e: unknown): AppError {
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
        if (status === false) continue;
        const probe = probes.find((f) => f.path === anchor);
        if (probe !== undefined) {
          probe.uidValidity = status.uidValidity === undefined ? null : Number(status.uidValidity);
          probe.uidNext = status.uidNext ?? null;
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

export function imapSessionFor(client: ImapFlow, settled: () => void): ImapSession {
  return {
    supportsMove: client.capabilities.has("MOVE"),
    supportsUidPlus: client.capabilities.has("UIDPLUS"),
    async mailboxInfo(folder, mailboxSignal) {
      try {
        const box = await client.mailboxOpen(folder, { readOnly: true });
        mailboxSignal.throwIfAborted();
        return ok({ uidValidity: box.uidValidity, uidNext: box.uidNext });
      } catch (e) {
        return err(guard(mailboxSignal, e));
      }
    },
    async fetchSince(folder, afterUid, limit, fetchSignal) {
      try {
        const box = await client.mailboxOpen(folder, { readOnly: true });
        fetchSignal.throwIfAborted();
        const lastPossible = Math.max(afterUid, box.uidNext - 1);
        if (afterUid >= lastPossible) return ok([]);
        const end = Math.min(afterUid + limit, lastPossible);
        const messages: ImapFetchedMessage[] = [];
        for await (const msg of client.fetch(
          `${afterUid + 1}:${end}`,
          { uid: true, source: true },
          { uid: true },
        )) {
          fetchSignal.throwIfAborted();
          if (msg.uid <= afterUid || msg.source === undefined) continue;
          messages.push({ uid: msg.uid, source: msg.source });
          if (messages.length >= limit) break;
        }
        return ok(messages.sort((a, b) => a.uid - b.uid));
      } catch (e) {
        return err(guard(fetchSignal, e));
      }
    },
    async fetchOne(folder, uid, oneSignal) {
      try {
        await client.mailboxOpen(folder, { readOnly: true });
        oneSignal.throwIfAborted();
        const found = await client.fetchOne(`${uid}`, { uid: true, source: true }, { uid: true });
        oneSignal.throwIfAborted();
        if (found === false || found.source === undefined) return ok(null);
        return ok({ uid: found.uid, source: found.source });
      } catch (e) {
        return err(guard(oneSignal, e));
      }
    },
    async fetchEnvelopes(folder, envelopeSignal) {
      try {
        await client.mailboxOpen(folder, { readOnly: true });
        envelopeSignal.throwIfAborted();
        const messages: { uid: number; messageId: string | null }[] = [];
        for await (const msg of client.fetch("1:*", { uid: true, envelope: true }, { uid: true })) {
          envelopeSignal.throwIfAborted();
          messages.push({ uid: msg.uid, messageId: msg.envelope?.messageId ?? null });
        }
        return ok(messages);
      } catch (e) {
        return err(guard(envelopeSignal, e));
      }
    },
    async searchSince(folder, since, sinceSignal) {
      try {
        const box = await client.mailboxOpen(folder, { readOnly: true });
        sinceSignal.throwIfAborted();
        if (box.exists === 0) return ok([]);
        const found = await client.search({ since }, { uid: true });
        sinceSignal.throwIfAborted();
        return ok(found === false || found === undefined ? [] : found);
      } catch (e) {
        return err(guard(sinceSignal, e));
      }
    },
    async fetchUids(folder, uids, uidsSignal) {
      if (uids.length === 0) return ok([]);
      try {
        await client.mailboxOpen(folder, { readOnly: true });
        uidsSignal.throwIfAborted();
        const messages: ImapFetchedMessage[] = [];
        for await (const msg of client.fetch(
          [...uids],
          { uid: true, source: true },
          { uid: true },
        )) {
          uidsSignal.throwIfAborted();
          if (msg.source === undefined) continue;
          messages.push({ uid: msg.uid, source: msg.source });
        }
        return ok(messages.sort((a, b) => b.uid - a.uid));
      } catch (e) {
        return err(guard(uidsSignal, e));
      }
    },
    async searchByMessageId(folder, messageIdHeader, searchSignal) {
      try {
        const box = await client.mailboxOpen(folder, { readOnly: true });
        searchSignal.throwIfAborted();
        if (box.exists === 0) return ok([]);
        const found = await client.search(
          { header: { "message-id": messageIdHeader } },
          { uid: true },
        );
        searchSignal.throwIfAborted();
        return ok(found === false || found === undefined ? [] : found);
      } catch (e) {
        return err(guard(searchSignal, e));
      }
    },
    async searchByThread(folder, rootMessageId, searchSignal) {
      try {
        const box = await client.mailboxOpen(folder, { readOnly: true });
        searchSignal.throwIfAborted();
        if (box.exists === 0) return ok([]);
        const bracketed = `<${rootMessageId}>`;
        const found = await client.search(
          {
            or: [
              { header: { "message-id": bracketed } },
              { header: { "in-reply-to": bracketed } },
              { header: { references: bracketed } },
            ],
          },
          { uid: true },
        );
        searchSignal.throwIfAborted();
        return ok(found === false || found === undefined ? [] : found);
      } catch (e) {
        return err(guard(searchSignal, e));
      }
    },
    async moveTo(folder, uids, target, moveSignal) {
      try {
        await client.mailboxOpen(folder);
        moveSignal.throwIfAborted();
        const moved = await client.messageMove(uids, target, { uid: true });
        moveSignal.throwIfAborted();
        if (moved === false) {
          return commandNotConfirmed("move", { folder, target, count: uids.length });
        }
        return ok(undefined);
      } catch (e) {
        return err(guard(moveSignal, e));
      }
    },
    async copyTo(folder, uids, target, copySignal) {
      try {
        await client.mailboxOpen(folder);
        copySignal.throwIfAborted();
        const copied = await client.messageCopy(uids, target, { uid: true });
        copySignal.throwIfAborted();
        if (copied === false) {
          return commandNotConfirmed("copy", { folder, target, count: uids.length });
        }
        return ok(undefined);
      } catch (e) {
        return err(guard(copySignal, e));
      }
    },
    async addFlags(folder, uids, flags, flagSignal) {
      try {
        await client.mailboxOpen(folder);
        flagSignal.throwIfAborted();
        const flagged = await client.messageFlagsAdd(uids, flags, { uid: true });
        flagSignal.throwIfAborted();
        if (flagged === false) {
          return commandNotConfirmed("flag", { folder, count: uids.length });
        }
        return ok(undefined);
      } catch (e) {
        return err(guard(flagSignal, e));
      }
    },
    async expunge(folder, uids, expungeSignal) {
      if (!client.capabilities.has("UIDPLUS")) {
        return err(
          new AppError(
            ERROR_IDS.IMAP_OPERATION_UNAVAILABLE,
            "imap cannot expunge specific messages without UIDPLUS",
            { folder },
          ),
        );
      }
      try {
        await client.mailboxOpen(folder);
        expungeSignal.throwIfAborted();
        const deleted = await client.messageDelete(uids, { uid: true });
        expungeSignal.throwIfAborted();
        if (deleted === false) {
          return commandNotConfirmed("expunge", { folder, count: uids.length });
        }
        return ok(undefined);
      } catch (e) {
        return err(guard(expungeSignal, e));
      }
    },
    async append(folder, source, appendSignal) {
      try {
        const appended = await client.append(folder, source);
        appendSignal.throwIfAborted();
        if (appended === false) {
          return err(
            new AppError(ERROR_IDS.IMAP_SENT_COPY_FAILED, "imap append was not confirmed", {
              folder,
            }),
          );
        }
        return ok(undefined);
      } catch (e) {
        return err(guard(appendSignal, e));
      }
    },
    async logout() {
      settled();
      await client.logout().catch(() => client.close());
    },
  };
}

export const openImapSession: ImapSessionFn = async (credentials, host, signal) => {
  const client = connectClient(credentials, host);
  const onAbort = () => {
    client.close();
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    await client.connect();
    signal.throwIfAborted();
  } catch (e) {
    signal.removeEventListener("abort", onAbort);
    return err(guard(signal, e));
  }
  const settled = (): void => {
    signal.removeEventListener("abort", onAbort);
  };
  return ok(imapSessionFor(client, settled));
};
