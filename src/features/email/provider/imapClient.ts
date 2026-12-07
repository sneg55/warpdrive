import { AuthenticationFailure, ImapFlow, type ListResponse } from "imapflow";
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

function errorCode(e: unknown): string | undefined {
  return typeof e === "object" && e !== null && "code" in e && typeof e.code === "string"
    ? e.code
    : undefined;
}

export function classifyImapError(e: unknown): AppError {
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

export const probeImapMailbox: ImapProbeFn = async (credentials, host, signal) => {
  const client = new ImapFlow({
    host,
    port: credentials.port,
    secure: credentials.secure,
    auth: { user: credentials.username, pass: credentials.password },
    tls: credentials.allowSelfSigned ? { rejectUnauthorized: false } : undefined,
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: IMAP_CONNECT_TIMEOUT_MS,
    socketTimeout: IMAP_SOCKET_TIMEOUT_MS,
  });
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
      const box = await client.mailboxOpen(anchor);
      signal.throwIfAborted();
      const probe = probes.find((f) => f.path === anchor);
      if (probe !== undefined) {
        probe.uidValidity = Number(box.uidValidity);
        probe.uidNext = box.uidNext;
      }
      await client.mailboxClose();
      signal.throwIfAborted();
    }
    return ok({ folders: probes });
  } catch (e) {
    if (signal.aborted) throw e;
    return err(classifyImapError(e));
  } finally {
    signal.removeEventListener("abort", onAbort);
    await client.logout().catch(() => client.close());
  }
};
