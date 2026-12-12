import { expect, it, vi } from "vitest";
import { ok } from "@/types/result";
import type { ImapSession } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";
import { imapProvider } from "./imapProvider";

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: false,
  port: 993,
  secure: true,
};

it("returns the bare Message-ID that identifies the stored outbound copy", async () => {
  const session = {
    searchByMessageId: vi.fn(() => Promise.resolve(ok([42]))),
    logout: vi.fn(() => Promise.resolve()),
  } as unknown as ImapSession;
  const provider = imapProvider(
    {
      host: "imap.example.com",
      credentials,
      storedCapabilities: {
        canTrash: false,
        maxRecipients: null,
        savesSentCopy: false,
        idempotentSend: false,
      },
      smtp: null,
      folders: { inbox: "INBOX", sent: "Sent", trash: null },
    },
    { openSession: () => Promise.resolve(ok(session)), sendSmtp: vi.fn() },
  );

  const result = await provider.findSentByMessageIdHeader({
    messageIdHeader: "<acc.key@example.com>",
    signal: AbortSignal.timeout(2000),
  });

  expect(result).toEqual(ok("acc.key@example.com"));
});
