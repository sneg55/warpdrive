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

const attachment = [
  "From: customer@example.com",
  "To: team@example.com",
  "Subject: report",
  "MIME-Version: 1.0",
  'Content-Type: multipart/mixed; boundary="BOUND"',
  "",
  "--BOUND",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "see attached",
  "--BOUND",
  'Content-Type: application/pdf; name="report.pdf"',
  'Content-Disposition: attachment; filename="report.pdf"',
  "Content-Transfer-Encoding: base64",
  "",
  "aGVsbG8gd29ybGQh",
  "--BOUND--",
];

function raw(headers: string[]): Buffer {
  return Buffer.from([...headers, ...attachment].join("\r\n"), "utf8");
}

function sessionFor(uidValidity: bigint, source: Buffer): ImapSession {
  return {
    mailboxInfo: vi.fn(() => Promise.resolve(ok({ uidValidity, uidNext: 10 }))),
    fetchOne: vi.fn(() => Promise.resolve(ok({ uid: 4, source }))),
    logout: vi.fn(() => Promise.resolve()),
  } as unknown as ImapSession;
}

function providerWith(session: ImapSession) {
  return imapProvider(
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
      folders: { inbox: "INBOX", sent: null, trash: null },
    },
    { openSession: () => Promise.resolve(ok(session)), sendSmtp: vi.fn() },
  );
}

function download(provider: ReturnType<typeof imapProvider>, messageId: string) {
  return provider.getAttachment({
    messageId,
    attachmentId: "1",
    providerFolder: "INBOX",
    providerUid: 4,
    signal: AbortSignal.timeout(2000),
  });
}

it("returns the attachment when the fetched message is the same message", async () => {
  const session = sessionFor(7n, raw(["Message-ID: <keep@x.test>"]));
  const result = await download(providerWith(session), "keep@x.test");
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(Buffer.from(result.value.dataBase64, "base64url").toString("utf8")).toBe("hello world!");
});

it("refuses a different message that now occupies the stored UID", async () => {
  const session = sessionFor(9n, raw(["Message-ID: <impostor@x.test>"]));
  const result = await download(providerWith(session), "keep@x.test");
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_014");
});

it("keeps a fallback identity working while its UIDVALIDITY is current", async () => {
  const session = sessionFor(7n, raw(["From: customer@example.com"]));
  const result = await download(providerWith(session), "INBOX/7/4");
  expect(result.ok).toBe(true);
});

it("refuses a fallback identity once the folder UIDVALIDITY changed", async () => {
  const session = sessionFor(9n, raw(["From: customer@example.com"]));
  const result = await download(providerWith(session), "INBOX/7/4");
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_014");
});
