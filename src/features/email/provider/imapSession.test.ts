import type { ImapFlow } from "imapflow";
import { expect, it, vi } from "vitest";
import { imapSessionFor } from "./imapClient";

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
