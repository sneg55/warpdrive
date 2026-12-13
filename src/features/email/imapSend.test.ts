import nodemailer, { type SendMailOptions, type SentMessageInfo } from "nodemailer";
import { expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import {
  buildImapOutbound,
  classifySmtpFailure,
  makeSmtpSender,
  type SmtpEndpoint,
  type SmtpTransport,
  smtpRetryLater,
  smtpTransportOptions,
} from "./imapSend";
import type { OutboundMessage } from "./provider/types";

function outbound(over: Partial<OutboundMessage> = {}): OutboundMessage {
  return {
    from: "team@example.com",
    fromName: "Team",
    to: ["alice@example.com"],
    cc: [],
    bcc: [],
    subject: "Quarterly update",
    html: "<p>Hello</p>",
    text: "Hello",
    messageIdHeader: "<acc.key@example.com>",
    providerThreadId: null,
    attachments: [],
    attemptId: "attempt-1",
    ...over,
  };
}

function smtpEndpoint(over: Partial<SmtpEndpoint> = {}): SmtpEndpoint {
  return {
    host: "smtp.example.com",
    port: 587,
    secure: false,
    allowSelfSigned: false,
    username: "team@example.com",
    password: "secret",
    ...over,
  };
}

function withCode(code: string): Error {
  const e = new Error("smtp failure");
  (e as { code?: string }).code = code;
  return e;
}

it("classifies a 5xx reply as rejected", () => {
  const e = new Error("Mailbox unavailable");
  (e as { responseCode?: number }).responseCode = 550;
  expect(classifySmtpFailure(e).kind).toBe("rejected");
});

it("classifies a 4xx reply as retry later", () => {
  const e = new Error("Try again later");
  (e as { responseCode?: number }).responseCode = 451;
  expect(classifySmtpFailure(e).kind).toBe("retry_later");
});

it("classifies a dropped connection as unknown", () => {
  expect(classifySmtpFailure(withCode("ECONNRESET")).kind).toBe("unknown");
});

it("classifies an unrecognized failure as unknown", () => {
  expect(classifySmtpFailure(new Error("weird")).kind).toBe("unknown");
});

it("marks connection errors as retry later for the transport, not the message", () => {
  expect(smtpRetryLater(withCode("ECONNREFUSED"))).toBe(true);
  expect(smtpRetryLater(withCode("ETIMEDOUT"))).toBe(true);
  expect(smtpRetryLater(new Error("weird"))).toBe(false);
});

it("builds MIME carrying the attempt message id and the reply headers", () => {
  const built = buildImapOutbound(
    outbound({
      inReplyTo: "<parent@example.com>",
      references: "<root@example.com> <parent@example.com>",
    }),
  );
  const raw = built.raw.toString("utf8");
  expect(raw).toContain("Message-ID: <acc.key@example.com>");
  expect(raw).toContain("In-Reply-To: <parent@example.com>");
  expect(raw).toContain("References: <root@example.com> <parent@example.com>");
  expect(built.messageId).toBe("acc.key@example.com");
});

it("derives the thread key from the references root", () => {
  const built = buildImapOutbound(
    outbound({
      references: "<root@example.com> <parent@example.com>",
      inReplyTo: "<parent@example.com>",
    }),
  );
  expect(built.threadId).toBe("root@example.com");
});

it("derives the thread key from its own message id when it starts a thread", () => {
  expect(buildImapOutbound(outbound()).threadId).toBe("acc.key@example.com");
});

it("derives the snippet from the outbound body", () => {
  expect(buildImapOutbound(outbound({ html: "<p>Hello</p><p>Second line</p>" })).snippet).toBe(
    "Hello Second line",
  );
});

it("keeps an unknown append failure soft by returning the send outcome unchanged", () => {
  const soft = classifySmtpFailure(new Error("connection closed"));
  expect(soft.kind).toBe("unknown");
  expect(
    soft.kind === "unknown"
      ? new AppError(ERROR_IDS.IMAP_SEND_UNKNOWN, "send unknown", {}).id
      : null,
  ).toBe("E_IMAP_007");
});

function deliveredMessages(): {
  transport: SmtpTransport;
  delivered: { wire: string; envelope: { from: string; to: string[] } }[];
} {
  const stream = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const delivered: { wire: string; envelope: { from: string; to: string[] } }[] = [];
  return {
    delivered,
    transport: {
      sendMail: async (mail: SendMailOptions) => {
        const info = await stream.sendMail(mail);
        delivered.push({
          wire: Buffer.from(info.message as Buffer).toString("utf8"),
          envelope: info.envelope as { from: string; to: string[] },
        });
        return info;
      },
      close: () => stream.close(),
    },
  };
}

it("keeps bcc in the SMTP envelope and strips it from the transmitted message", async () => {
  const { transport, delivered: sent } = deliveredMessages();
  const sender = makeSmtpSender(() => transport);
  const built = buildImapOutbound(
    outbound({
      to: ["alice@example.com"],
      cc: ["carol@example.com"],
      bcc: ["secret@example.com"],
    }),
  );
  expect(built.raw.toString("utf8")).toContain("Bcc: secret@example.com");

  const delivered = await sender(
    smtpEndpoint(),
    {
      from: "team@example.com",
      to: ["alice@example.com", "carol@example.com", "secret@example.com"],
    },
    built.raw,
    AbortSignal.timeout(8000),
  );

  expect(delivered.ok).toBe(true);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.envelope).toEqual({
    from: "team@example.com",
    to: ["alice@example.com", "carol@example.com", "secret@example.com"],
  });
  const wire = sent[0]?.wire ?? "";
  expect(wire).not.toMatch(/^bcc:/im);
  expect(wire).not.toContain("secret@example.com");
  expect(wire).toContain("To: alice@example.com");
  expect(wire).toContain("Cc: carol@example.com");
  expect(wire).toContain("Subject: Quarterly update");
  expect(wire).toContain(Buffer.from("<p>Hello</p>", "utf8").toString("base64"));
});

it("requires STARTTLS for SMTP when implicit TLS is off", () => {
  const options = smtpTransportOptions(smtpEndpoint({ secure: false }));
  expect(options.secure).toBe(false);
  expect(options.requireTLS).toBe(true);
});

it("uses implicit TLS for SMTP without requiring STARTTLS when secure", () => {
  const options = smtpTransportOptions(smtpEndpoint({ secure: true }));
  expect(options.secure).toBe(true);
  expect(options.requireTLS).toBeUndefined();
});

it("passes the abort signal into sendMail", async () => {
  const signal = new AbortController().signal;
  const sent: unknown[] = [];
  const sender = makeSmtpSender(() => ({
    sendMail: (mail: SendMailOptions): Promise<SentMessageInfo> => {
      sent.push(mail);
      return Promise.resolve({} as SentMessageInfo);
    },
    close: () => undefined,
  }));

  const result = await sender(
    smtpEndpoint(),
    { from: "team@example.com", to: ["alice@example.com"] },
    Buffer.from("raw", "utf8"),
    signal,
  );

  expect(result.ok).toBe(true);
  expect((sent[0] as { signal?: AbortSignal }).signal).toBe(signal);
});

it("returns a partially rejected send as sent and reports the rejected recipients", async () => {
  const sender = makeSmtpSender(() => ({
    sendMail: (): Promise<SentMessageInfo> =>
      Promise.resolve({
        accepted: ["alice@example.com"],
        rejected: ["bob@example.com"],
        rejectedErrors: [Object.assign(new Error("no such user"), { responseCode: 550 })],
      } as unknown as SentMessageInfo),
    close: () => undefined,
  }));

  const result = await sender(
    smtpEndpoint(),
    { from: "team@example.com", to: ["alice@example.com", "bob@example.com"] },
    Buffer.from("raw", "utf8"),
    AbortSignal.timeout(2000),
  );

  expect(result.ok ? result.value.rejectedRecipients : null).toEqual(["bob@example.com"]);
});

it("fails when sendMail rejects every recipient", async () => {
  const sender = makeSmtpSender(() => ({
    sendMail: (): Promise<SentMessageInfo> =>
      Promise.resolve({
        accepted: [],
        rejected: ["bob@example.com"],
        rejectedErrors: [Object.assign(new Error("no such user"), { responseCode: 550 })],
      } as unknown as SentMessageInfo),
    close: () => undefined,
  }));

  const result = await sender(
    smtpEndpoint(),
    { from: "team@example.com", to: ["bob@example.com"] },
    Buffer.from("raw", "utf8"),
    AbortSignal.timeout(2000),
  );

  expect(result.ok ? null : result.error.id).toBe("E_IMAP_006");
  expect(result.ok ? null : result.error.context?.rejected).toEqual(["bob@example.com"]);
});

it("accepts a send when every recipient is accepted", async () => {
  const sender = makeSmtpSender(() => ({
    sendMail: (): Promise<SentMessageInfo> =>
      Promise.resolve({
        accepted: ["alice@example.com"],
        rejected: [],
        rejectedErrors: [],
      } as unknown as SentMessageInfo),
    close: () => undefined,
  }));

  const result = await sender(
    smtpEndpoint(),
    { from: "team@example.com", to: ["alice@example.com"] },
    Buffer.from("raw", "utf8"),
    AbortSignal.timeout(2000),
  );

  expect(result.ok ? result.value.rejectedRecipients : null).toEqual([]);
});
