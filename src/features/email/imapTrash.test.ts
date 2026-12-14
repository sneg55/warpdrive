import { expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { err, ok, type Result } from "@/types/result";
import { trashImapThread } from "./imapTrash";

interface FakeSession {
  supportsMove: boolean;
  supportsUidPlus: boolean;
  searchByThread: (
    folder: string,
    root: string,
    s: AbortSignal,
  ) => Promise<Result<number[], AppError>>;
  moveTo: (folder: string, uids: number[], target: string, s: AbortSignal) => Promise<unknown>;
  copyTo: (folder: string, uids: number[], target: string, s: AbortSignal) => Promise<unknown>;
  addFlags: (folder: string, uids: number[], flags: string[], s: AbortSignal) => Promise<unknown>;
  expunge: (folder: string, uids: number[], s: AbortSignal) => Promise<unknown>;
}

function session(over: Partial<FakeSession> = {}): FakeSession {
  return {
    supportsMove: true,
    supportsUidPlus: true,
    searchByThread: vi.fn(() => Promise.resolve(ok([4, 9]))),
    moveTo: vi.fn(() => Promise.resolve(ok(undefined))),
    copyTo: vi.fn(() => Promise.resolve(ok(undefined))),
    addFlags: vi.fn(() => Promise.resolve(ok(undefined))),
    expunge: vi.fn(() => Promise.resolve(ok(undefined))),
    ...over,
  };
}

const args = {
  inboxFolder: "INBOX",
  sentFolder: "Sent",
  trashFolder: "Trash",
  rootMessageId: "root@example.com",
};
const signal = AbortSignal.timeout(8000);

it("moves the thread UIDs to Trash when the server advertises MOVE", async () => {
  const s = session();
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok).toBe(true);
  expect(s.moveTo).toHaveBeenCalledWith("INBOX", [4, 9], "Trash", signal);
  expect(s.copyTo).not.toHaveBeenCalled();
});

it("copies, flags and expunges the same UIDs when MOVE is not advertised but UIDPLUS is", async () => {
  const s = session({ supportsMove: false });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok).toBe(true);
  expect(s.copyTo).toHaveBeenCalledWith("INBOX", [4, 9], "Trash", signal);
  expect(s.addFlags).toHaveBeenCalledWith("INBOX", [4, 9], ["\\Deleted"], signal);
  expect(s.expunge).toHaveBeenCalledWith("INBOX", [4, 9], signal);
});

it("expunges only the thread UIDs so other deleted mail survives", async () => {
  const s = session({ supportsMove: false });
  await trashImapThread(s as never, args, signal);
  expect(s.expunge).toHaveBeenCalledWith("INBOX", [4, 9], signal);
});

it("stops before flagging and expunging when the copy fails", async () => {
  const s = session({
    supportsMove: false,
    copyTo: () =>
      Promise.resolve(err(new AppError(ERROR_IDS.IMAP_TRASH_FAILED, "copy failed", {}))),
  });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_011");
  expect(s.addFlags).not.toHaveBeenCalled();
  expect(s.expunge).not.toHaveBeenCalled();
});

it("fails with an E_IMAP_012 typed error when the mailbox has no Trash folder", async () => {
  const s = session();
  const result = await trashImapThread(s as never, { ...args, trashFolder: null }, signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_012");
  expect(s.searchByThread).not.toHaveBeenCalled();
});

it("is a no-op when no message belongs to the thread", async () => {
  const s = session({ searchByThread: vi.fn(() => Promise.resolve(ok([]))) });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok).toBe(true);
  expect(s.moveTo).not.toHaveBeenCalled();
});

it("propagates a search failure", async () => {
  const s = session({
    searchByThread: vi.fn(() =>
      Promise.resolve(err(new AppError(ERROR_IDS.IMAP_CONNECTION_FAILED, "boom", {}))),
    ),
  });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_002");
});

it("propagates a move failure without falling back to copy", async () => {
  const s = session({
    moveTo: () => Promise.resolve(err(new AppError(ERROR_IDS.IMAP_TRASH_FAILED, "boom", {}))),
  });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_011");
  expect(s.copyTo).not.toHaveBeenCalled();
});

it("refuses to trash without MOVE or UIDPLUS instead of expunging the whole mailbox", async () => {
  const s = session({ supportsMove: false, supportsUidPlus: false });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_010");
  expect(s.searchByThread).not.toHaveBeenCalled();
  expect(s.copyTo).not.toHaveBeenCalled();
  expect(s.addFlags).not.toHaveBeenCalled();
  expect(s.expunge).not.toHaveBeenCalled();
});

it("moves the Sent-side UIDs too so sent-only threads leave Sent", async () => {
  const s = session({
    searchByThread: vi.fn((folder: string) => Promise.resolve(ok(folder === "Sent" ? [9] : []))),
  });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok).toBe(true);
  expect(s.searchByThread).toHaveBeenCalledWith("INBOX", args.rootMessageId, signal);
  expect(s.searchByThread).toHaveBeenCalledWith("Sent", args.rootMessageId, signal);
  expect(s.moveTo).toHaveBeenCalledWith("Sent", [9], "Trash", signal);
  expect(s.moveTo).not.toHaveBeenCalledWith("INBOX", expect.anything(), "Trash", signal);
});

it("moves each side of a mixed thread from its own folder", async () => {
  const s = session({
    searchByThread: vi.fn((folder: string) => Promise.resolve(ok(folder === "Sent" ? [9] : [4]))),
  });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok).toBe(true);
  expect(s.moveTo).toHaveBeenCalledWith("INBOX", [4], "Trash", signal);
  expect(s.moveTo).toHaveBeenCalledWith("Sent", [9], "Trash", signal);
});

it("copy-and-expunges each side from its own folder without MOVE", async () => {
  const s = session({
    supportsMove: false,
    searchByThread: vi.fn((folder: string) => Promise.resolve(ok(folder === "Sent" ? [9] : [4]))),
  });
  const result = await trashImapThread(s as never, args, signal);
  expect(result.ok).toBe(true);
  expect(s.copyTo).toHaveBeenCalledWith("INBOX", [4], "Trash", signal);
  expect(s.addFlags).toHaveBeenCalledWith("INBOX", [4], ["\\Deleted"], signal);
  expect(s.expunge).toHaveBeenCalledWith("INBOX", [4], signal);
  expect(s.copyTo).toHaveBeenCalledWith("Sent", [9], "Trash", signal);
  expect(s.addFlags).toHaveBeenCalledWith("Sent", [9], ["\\Deleted"], signal);
  expect(s.expunge).toHaveBeenCalledWith("Sent", [9], signal);
});

it("searches only INBOX when the mailbox has no Sent folder", async () => {
  const s = session();
  const result = await trashImapThread(s as never, { ...args, sentFolder: null }, signal);
  expect(result.ok).toBe(true);
  expect(s.searchByThread).toHaveBeenCalledTimes(1);
  expect(s.searchByThread).toHaveBeenCalledWith("INBOX", args.rootMessageId, signal);
});
