import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { ok } from "@/types/result";
import type { ImapSession } from "./imapClient";

export interface FakeBox {
  uidValidity: number;
  next: number;
  bodies: Map<number, Buffer>;
}

export function rawMessage(headers: string[], body: string): Buffer {
  return Buffer.from([...headers, "", body].join("\r\n"), "utf8");
}

export function fakeBoxes(names: string[]): Map<string, FakeBox> {
  const boxes = new Map<string, FakeBox>();
  for (const name of names) boxes.set(name, { uidValidity: 7, next: 1, bodies: new Map() });
  return boxes;
}

export function appendTo(
  boxes: Map<string, FakeBox>,
  folder: string,
  headers: string[],
  body: string,
): number {
  const box = boxes.get(folder);
  if (box === undefined)
    throw new AppError(ERROR_IDS.EMAIL_MAILBOX_NOT_FOUND, "no such test folder", { folder });
  const uid = box.next;
  box.next += 1;
  box.bodies.set(uid, rawMessage(headers, body));
  return uid;
}

export function fakeSession(boxes: Map<string, FakeBox>): ImapSession {
  const box = (folder: string): FakeBox => {
    const found = boxes.get(folder);
    if (found === undefined)
      throw new AppError(ERROR_IDS.EMAIL_MAILBOX_NOT_FOUND, "no such test folder", { folder });
    return found;
  };
  return {
    supportsMove: true,
    supportsUidPlus: true,
    mailboxInfo: (folder) =>
      Promise.resolve(
        ok({ uidValidity: BigInt(box(folder).uidValidity), uidNext: box(folder).next }),
      ),
    fetchSince: (folder, afterUid, limit) => {
      const found = box(folder);
      const lastPossible = Math.max(afterUid, found.next - 1);
      if (afterUid >= lastPossible) return Promise.resolve(ok([]));
      const end = Math.min(afterUid + limit, lastPossible);
      return Promise.resolve(
        ok(
          [...found.bodies.entries()]
            .filter(([uid]) => uid > afterUid && uid <= end)
            .sort(([a], [b]) => a - b)
            .map(([uid, source]) => ({ uid, source })),
        ),
      );
    },
    fetchOne: (folder, uid) => {
      const source = box(folder).bodies.get(uid);
      return Promise.resolve(ok(source === undefined ? null : { uid, source }));
    },
    fetchEnvelopes: (folder, range) =>
      Promise.resolve(
        ok(
          [...box(folder).bodies.entries()]
            .filter(([uid]) => range === null || (uid >= range.from && uid <= range.to))
            .map(([uid, source]) => {
              const header = /^message-id:\s*(.+)$/im.exec(source.toString("utf8"));
              const raw = header?.[1]?.trim() ?? null;
              return { uid, messageId: raw === "" ? null : raw };
            }),
        ),
      ),
    searchSince: (folder, since) => {
      const inWindow = [...box(folder).bodies.entries()]
        .filter(([, source]) => {
          const header = /^date:\s*(.+)$/im.exec(source.toString("utf8"));
          if (header === null) return true;
          const sentAt = new Date(header[1] ?? "");
          return Number.isNaN(sentAt.getTime()) ? true : sentAt >= since;
        })
        .map(([uid]) => uid);
      return Promise.resolve(ok(inWindow.sort((a, b) => a - b)));
    },
    searchSinceRange: (folder, since, lowUid, highUid) => {
      const inWindow = [...box(folder).bodies.entries()]
        .filter(([uid, source]) => {
          if (uid < lowUid || uid > highUid) return false;
          const header = /^date:\s*(.+)$/im.exec(source.toString("utf8"));
          if (header === null) return true;
          const sentAt = new Date(header[1] ?? "");
          return Number.isNaN(sentAt.getTime()) ? true : sentAt >= since;
        })
        .map(([uid]) => uid);
      return Promise.resolve(ok(inWindow.sort((a, b) => a - b)));
    },
    fetchUids: (folder, uids) => {
      const messages = uids
        .map((uid) => ({ uid, source: box(folder).bodies.get(uid) }))
        .filter((m): m is { uid: number; source: Buffer } => m.source !== undefined)
        .sort((a, b) => b.uid - a.uid);
      return Promise.resolve(ok(messages));
    },
    searchByMessageId: (folder, messageIdHeader) =>
      Promise.resolve(
        ok(
          [...box(folder).bodies.entries()]
            .filter(([, source]) =>
              source.toString("utf8").toLowerCase().includes(messageIdHeader.toLowerCase()),
            )
            .map(([uid]) => uid),
        ),
      ),
    searchByThread: (folder, rootMessageId) =>
      Promise.resolve(
        ok(
          [...box(folder).bodies.entries()]
            .filter(([, source]) =>
              source.toString("utf8").toLowerCase().includes(rootMessageId.toLowerCase()),
            )
            .map(([uid]) => uid),
        ),
      ),
    append: () => Promise.resolve(ok(undefined)),
    moveTo: () => Promise.resolve(ok(undefined)),
    copyTo: () => Promise.resolve(ok(undefined)),
    addFlags: () => Promise.resolve(ok(undefined)),
    expunge: () => Promise.resolve(ok(undefined)),
    logout: () => Promise.resolve(),
  };
}
