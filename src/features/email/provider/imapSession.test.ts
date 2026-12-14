import type { ImapFlow } from "imapflow";
import { expect, it, vi } from "vitest";
import { type ImapSession, imapSessionFor } from "./imapClient";

const signal = AbortSignal.timeout(2000);

function fakeClient(capabilities: Map<string, boolean | number>) {
  const mailboxOpen = vi.fn(() => Promise.resolve({ path: "INBOX" }));
  const messageDelete = vi.fn(() => Promise.resolve(true));
  return {
    mailboxOpen,
    messageDelete,
    client: {
      capabilities,
      mailboxOpen,
      messageDelete,
      logout: vi.fn(() => Promise.resolve()),
      close: vi.fn(),
    } as unknown as ImapFlow,
  };
}

it("refuses to expunge specific UIDs when the server lacks UIDPLUS", async () => {
  const { client, mailboxOpen, messageDelete } = fakeClient(new Map([["MOVE", true]]));
  const session = imapSessionFor(client, () => undefined);

  const result = await session.expunge("INBOX", [4, 9], signal);

  expect(result.ok ? null : result.error.id).toBe("E_IMAP_010");
  expect(session.supportsUidPlus).toBe(false);
  expect(mailboxOpen).not.toHaveBeenCalled();
  expect(messageDelete).not.toHaveBeenCalled();
});

it("expunges only the given UIDs when the server advertises UIDPLUS", async () => {
  const { client, messageDelete } = fakeClient(new Map([["UIDPLUS", true]]));
  const session = imapSessionFor(client, () => undefined);

  const result = await session.expunge("INBOX", [4, 9], signal);

  expect(result.ok).toBe(true);
  expect(session.supportsUidPlus).toBe(true);
  expect(messageDelete).toHaveBeenCalledWith([4, 9], { uid: true });
});

function sessionWith(overrides: Record<string, unknown>): ImapSession {
  const client = {
    capabilities: new Map([["UIDPLUS", true]]),
    mailboxOpen: vi.fn(() => Promise.resolve({ path: "INBOX" })),
    messageCopy: vi.fn(() => Promise.resolve({ uidMap: new Map() })),
    messageMove: vi.fn(() => Promise.resolve({ uidMap: new Map() })),
    messageFlagsAdd: vi.fn(() => Promise.resolve(true)),
    messageDelete: vi.fn(() => Promise.resolve(true)),
    append: vi.fn(() => Promise.resolve({ uid: 1 })),
    search: vi.fn(() => Promise.resolve([])),
    logout: vi.fn(() => Promise.resolve()),
    close: vi.fn(),
    ...overrides,
  } as unknown as ImapFlow;
  return imapSessionFor(client, () => undefined);
}

it("fails the copy when the server does not confirm it", async () => {
  const session = sessionWith({ messageCopy: vi.fn(() => Promise.resolve(false)) });
  const result = await session.copyTo("INBOX", [4, 9], "Trash", signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_011");
});

it("fails the move when the server does not confirm it", async () => {
  const session = sessionWith({ messageMove: vi.fn(() => Promise.resolve(false)) });
  const result = await session.moveTo("INBOX", [4, 9], "Trash", signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_011");
});

it("fails the flag change when the server does not confirm it", async () => {
  const session = sessionWith({ messageFlagsAdd: vi.fn(() => Promise.resolve(false)) });
  const result = await session.addFlags("INBOX", [4, 9], ["\\Deleted"], signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_011");
});

it("fails the expunge when the server does not confirm it", async () => {
  const session = sessionWith({ messageDelete: vi.fn(() => Promise.resolve(false)) });
  const result = await session.expunge("INBOX", [4, 9], signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_011");
});

it("fails the append when the server does not confirm it", async () => {
  const session = sessionWith({ append: vi.fn(() => Promise.resolve(false)) });
  const result = await session.append("Sent", Buffer.from("raw"), signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_008");
});

it("fails searchSince when the server refuses the search", async () => {
  const session = sessionWith({ search: vi.fn(() => Promise.resolve(false)) });
  const result = await session.searchSince("INBOX", new Date(), signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_015");
});

it("fails searchByMessageId when the search does not complete", async () => {
  const session = sessionWith({ search: vi.fn(() => Promise.resolve(undefined)) });
  const result = await session.searchByMessageId("INBOX", "<m@x.test>", signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_015");
});

it("fails searchByThread when the server refuses the search", async () => {
  const session = sessionWith({ search: vi.fn(() => Promise.resolve(false)) });
  const result = await session.searchByThread("INBOX", "root@x.test", signal);
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_015");
});

it("searches a bounded UID window", async () => {
  const since = new Date("2025-01-01T00:00:00Z");
  const search = vi.fn(() => Promise.resolve([1000, 999]));
  const session = sessionWith({ search });

  const result = await session.searchSinceRange("INBOX", since, 801, 1000, signal);

  expect(result).toEqual({ ok: true, value: [1000, 999] });
  expect(search).toHaveBeenCalledWith({ since, uid: "801:1000" }, { uid: true });
});
