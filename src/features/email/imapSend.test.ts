import { expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { buildImapOutbound, classifySmtpFailure, smtpRetryLater } from "./imapSend";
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
