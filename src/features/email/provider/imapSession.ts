import type { ImapFlow } from "imapflow";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import {
  connectClient,
  guard,
  type ImapFetchedMessage,
  type ImapSession,
  type ImapSessionFn,
} from "./imapProtocol";

function commandNotConfirmed(
  command: string,
  context: Record<string, unknown>,
): Result<never, AppError> {
  return err(
    new AppError(ERROR_IDS.IMAP_TRASH_FAILED, `imap ${command} was not confirmed`, context),
  );
}

function searchResult(
  found: number[] | false | undefined,
  folder: string,
): Result<number[], AppError> {
  if (found === false || found === undefined) {
    return err(
      new AppError(ERROR_IDS.IMAP_SEARCH_FAILED, "imap search did not complete", { folder }),
    );
  }
  return ok(found);
}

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
    async fetchEnvelopes(folder, range, envelopeSignal) {
      try {
        envelopeSignal.throwIfAborted();
        if (range !== null && range.to < range.from) return ok([]);
        await client.mailboxOpen(folder, { readOnly: true });
        envelopeSignal.throwIfAborted();
        const messages: { uid: number; messageId: string | null }[] = [];
        const query = range === null ? "1:*" : `${range.from}:${range.to}`;
        for await (const msg of client.fetch(query, { uid: true, envelope: true }, { uid: true })) {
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
        return searchResult(found, folder);
      } catch (e) {
        return err(guard(sinceSignal, e));
      }
    },
    async searchSinceRange(folder, since, lowUid, highUid, searchSignal) {
      try {
        const box = await client.mailboxOpen(folder, { readOnly: true });
        searchSignal.throwIfAborted();
        if (box.exists === 0) return ok([]);
        const found = await client.search({ since, uid: `${lowUid}:${highUid}` }, { uid: true });
        searchSignal.throwIfAborted();
        return searchResult(found, folder);
      } catch (e) {
        return err(guard(searchSignal, e));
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
        return searchResult(found, folder);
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
        return searchResult(found, folder);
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
