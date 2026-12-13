import { expect, it, vi } from "vitest";
import { ok } from "@/types/result";
import type { SmtpSendFn } from "../imapSend";
import type { ImapSessionFn } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";
import { type ImapProviderConfig, imapProvider } from "./imapProvider";
import type { OutboundMessage } from "./types";

function credentials(secure: boolean): ImapCredentials {
  return {
    username: "team@example.com",
    password: "secret",
    allowSelfSigned: false,
    port: 993,
    secure,
  };
}

function config(imapSecure: boolean, smtpSecure: boolean, smtpPort: number): ImapProviderConfig {
  return {
    host: "imap.example.com",
    credentials: credentials(imapSecure),
    storedCapabilities: {
      canTrash: true,
      maxRecipients: null,
      savesSentCopy: false,
      idempotentSend: false,
    },
    smtp: { host: "smtp.example.com", port: smtpPort, secure: smtpSecure },
    folders: { inbox: "INBOX", sent: null, trash: "Trash" },
  };
}

function outbound(): OutboundMessage {
  return {
    from: "team@example.com",
    fromName: "Team",
    to: ["alice@example.com"],
    cc: [],
    bcc: [],
    subject: "Hello",
    html: "<p>Hi</p>",
    text: "Hi",
    messageIdHeader: "<acc.key@example.com>",
    providerThreadId: null,
    attachments: [],
    attemptId: "attempt-1",
  };
}

async function sentEndpoint(
  imapSecure: boolean,
  smtpSecure: boolean,
  smtpPort: number,
): Promise<{ secure?: boolean; port?: number }> {
  const sendSmtp = vi.fn<SmtpSendFn>(() => Promise.resolve(ok(undefined)));
  const provider = imapProvider(config(imapSecure, smtpSecure, smtpPort), {
    openSession: vi.fn<ImapSessionFn>(),
    sendSmtp,
  });
  const result = await provider.send({
    message: outbound(),
    signal: AbortSignal.timeout(2000),
  });
  expect(result.ok).toBe(true);
  return sendSmtp.mock.calls[0]?.[0] ?? {};
}

it("uses SMTP STARTTLS when the SMTP security setting asks for it, even on port 465", async () => {
  expect(await sentEndpoint(true, false, 465)).toMatchObject({ secure: false });
});

it("uses implicit SMTP TLS when the SMTP security setting asks for it, even on port 587", async () => {
  expect(await sentEndpoint(true, true, 587)).toMatchObject({ secure: true });
});

it("does not inherit SMTP TLS from the IMAP security setting", async () => {
  expect(await sentEndpoint(false, true, 465)).toMatchObject({ secure: true });
  expect(await sentEndpoint(true, false, 587)).toMatchObject({ secure: false });
});
