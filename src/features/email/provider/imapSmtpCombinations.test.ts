import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sendViaSmtp } from "../imapSend";
import { getImapTest } from "./imap-test-helpers";
import { openImapSession } from "./imapClient";
import type { ImapCredentials } from "./imapCredentials";
import { imapProvider } from "./imapProvider";
import { getSmtpTest } from "./smtp-test-helpers";
import type { OutboundMessage } from "./types";

const imap = getImapTest();
const smtp = getSmtpTest();

const combinations = [
  ["IMAPS + SMTP SSL/TLS", true, true, "tls"],
  ["IMAPS + SMTP STARTTLS", true, false, "starttls"],
  ["IMAP STARTTLS + SMTP SSL/TLS", false, true, "tls"],
  ["IMAP STARTTLS + SMTP STARTTLS", false, false, "starttls"],
] as const;

function credentials(secure: boolean): ImapCredentials {
  return {
    username: imap?.user ?? "imap1",
    password: imap?.password ?? "imap-password",
    allowSelfSigned: true,
    port: secure ? (imap?.securePort ?? 31993) : (imap?.starttlsPort ?? 31143),
    secure,
  };
}

function outbound(id: string): OutboundMessage {
  return {
    from: "imap1@warpdrive.local",
    fromName: "IMAP Test",
    to: ["recipient@example.com"],
    cc: [],
    bcc: [],
    subject: `SMTP combination ${id}`,
    html: "<p>combination test</p>",
    text: "combination test",
    messageIdHeader: `<${id}@warpdrive.local>`,
    providerThreadId: null,
    attachments: [],
    attemptId: id,
  };
}

describe.skipIf(imap === null || smtp === null)("IMAP and SMTP TLS combinations", () => {
  it.each(
    combinations,
  )("%s connects over IMAP and delivers over SMTP", async (_name, imapSecure, smtpSecure, smtpMode) => {
    const signal = AbortSignal.timeout(20_000);
    const imapCredentials = credentials(imapSecure);

    const session = await openImapSession(imapCredentials, imap!.host, signal);
    expect(session.ok).toBe(true);
    if (!session.ok) return;
    const inbox = await session.value.mailboxInfo("INBOX", signal);
    expect(inbox.ok).toBe(true);
    await session.value.logout(signal);

    const provider = imapProvider(
      {
        host: imap!.host,
        credentials: imapCredentials,
        storedCapabilities: {
          canTrash: false,
          maxRecipients: null,
          savesSentCopy: false,
          idempotentSend: false,
        },
        smtp: {
          host: smtpMode === "tls" ? smtp!.tlsHost : smtp!.starttlsHost,
          port: smtpMode === "tls" ? smtp!.tlsPort : smtp!.starttlsPort,
          secure: smtpSecure,
        },
        folders: { inbox: "INBOX", sent: null, trash: null },
      },
      {
        openSession: () => openImapSession(imapCredentials, imap!.host, signal),
        sendSmtp: sendViaSmtp,
      },
    );

    const id = randomUUID();
    const result = await provider.send({ message: outbound(id), signal });
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.value).toMatchObject({ kind: "sent" });
  });
});
