import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb } from "@/test/db";
import { err, ok } from "@/types/result";
import { appendTo, fakeBoxes, fakeSession } from "./imap-fake-session.test-helpers";
import type { ImapCredentials } from "./imapCredentials";
import { type ImapProviderConfig, imapProvider } from "./imapProvider";
import type { OutboundMessage } from "./types";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: true,
  port: 993,
  secure: true,
};

function config(over: Partial<ImapProviderConfig> = {}): ImapProviderConfig {
  return {
    host: "imap.example.com",
    credentials,
    storedCapabilities: {
      canTrash: true,
      maxRecipients: null,
      savesSentCopy: true,
      idempotentSend: false,
    },
    smtp: { host: "smtp.example.com", port: 465 },
    folders: { inbox: "INBOX", sent: "Sent", trash: "Trash" },
    ...over,
  };
}

function outbound(over: Partial<OutboundMessage> = {}): OutboundMessage {
  return {
    from: "team@example.com",
    fromName: "Team",
    to: ["alice@example.com"],
    cc: [],
    bcc: [],
    subject: "Hello",
    html: "<p>Hi there</p>",
    text: "Hi there",
    messageIdHeader: "<acc.key@example.com>",
    providerThreadId: null,
    attachments: [],
    attemptId: "attempt-1",
    ...over,
  };
}

beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.db.execute(sql`TRUNCATE users CASCADE`);
});

it("sends over SMTP and appends the same bytes to Sent", async () => {
  const boxes = fakeBoxes(["INBOX", "Sent", "Trash"]);
  const appended: Buffer[] = [];
  const session = fakeSession(boxes);
  vi.spyOn(session, "append").mockImplementation((_folder, source) => {
    appended.push(source);
    return Promise.resolve(ok(undefined));
  });
  const sendSmtp = vi.fn(() => Promise.resolve(ok({ rejectedRecipients: [] })));
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(session)),
    sendSmtp,
  });
  const result = await provider.send({ message: outbound(), signal: AbortSignal.timeout(8000) });
  expect(result.ok && result.value.kind).toBe("sent");
  expect(result.ok && result.value.kind === "sent" ? result.value.providerThreadId : null).toBe(
    "acc.key@example.com",
  );
  expect(sendSmtp).toHaveBeenCalledTimes(1);
  expect(appended).toHaveLength(1);
  expect(appended[0]?.toString("utf8")).toContain("Message-ID: <acc.key@example.com>");
});

it("appends the Sent copy when only some recipients are rejected", async () => {
  const boxes = fakeBoxes(["INBOX", "Sent"]);
  const appended: Buffer[] = [];
  const session = fakeSession(boxes);
  vi.spyOn(session, "append").mockImplementation((_folder, source) => {
    appended.push(source);
    return Promise.resolve(ok(undefined));
  });
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(session)),
    sendSmtp: () => Promise.resolve(ok({ rejectedRecipients: ["bob@example.com"] })),
  });
  const result = await provider.send({ message: outbound(), signal: AbortSignal.timeout(8000) });
  expect(result.ok && result.value).toMatchObject({
    kind: "sent",
    rejectedRecipients: ["bob@example.com"],
  });
  expect(appended).toHaveLength(1);
});

it("still reports sent when the Sent append fails", async () => {
  const boxes = fakeBoxes(["INBOX", "Sent"]);
  const session = fakeSession(boxes);
  vi.spyOn(session, "append").mockImplementation(() =>
    Promise.resolve(err(new AppError(ERROR_IDS.IMAP_SENT_COPY_FAILED, "append failed", {}))),
  );
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(session)),
    sendSmtp: () => Promise.resolve(ok({ rejectedRecipients: [] })),
  });
  const result = await provider.send({ message: outbound(), signal: AbortSignal.timeout(8000) });
  expect(result.ok && result.value.kind).toBe("sent");
});

it("classifies a rejected SMTP reply", async () => {
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(fakeSession(fakeBoxes(["INBOX", "Sent"])))),
    sendSmtp: () =>
      Promise.resolve(err(new AppError(ERROR_IDS.IMAP_SEND_REJECTED, "rejected", {}))),
  });
  const result = await provider.send({ message: outbound(), signal: AbortSignal.timeout(8000) });
  expect(result.ok && result.value.kind).toBe("rejected");
});

it("classifies an unknown SMTP outcome", async () => {
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(fakeSession(fakeBoxes(["INBOX", "Sent"])))),
    sendSmtp: () => Promise.resolve(err(new AppError(ERROR_IDS.IMAP_SEND_UNKNOWN, "unknown", {}))),
  });
  const result = await provider.send({ message: outbound(), signal: AbortSignal.timeout(8000) });
  expect(result.ok && result.value.kind).toBe("unknown");
});

it("refuses to send when the mailbox has no submission endpoint", async () => {
  const provider = imapProvider(config({ smtp: null }), {
    openSession: () => Promise.resolve(ok(fakeSession(fakeBoxes(["INBOX"])))),
    sendSmtp: vi.fn(),
  });
  const result = await provider.send({ message: outbound(), signal: AbortSignal.timeout(8000) });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_010");
});

it("reads the appended copy back for its snippet and thread key", async () => {
  const boxes = fakeBoxes(["INBOX", "Sent"]);
  appendTo(
    boxes,
    "Sent",
    [
      "Message-ID: <acc.key@example.com>",
      "From: team@example.com",
      "To: alice@example.com",
      "Subject: Hello",
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
      "References: <root@example.com>",
    ],
    "Hi there",
  );
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(fakeSession(boxes))),
    sendSmtp: vi.fn(),
  });
  const result = await provider.sentCopy({
    providerMessageId: "acc.key@example.com",
    signal: AbortSignal.timeout(8000),
  });
  expect(result.ok ? result.value.threadId : null).toBe("root@example.com");
  expect(result.ok ? result.value.snippet : null).toBe("Hi there");
});

it("falls back to the message id when the appended copy cannot be found", async () => {
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(fakeSession(fakeBoxes(["INBOX", "Sent"])))),
    sendSmtp: vi.fn(),
  });
  const result = await provider.sentCopy({
    providerMessageId: "missing@example.com",
    signal: AbortSignal.timeout(8000),
  });
  expect(result.ok ? result.value : null).toEqual({
    threadId: "missing@example.com",
    snippet: null,
  });
});

it("fails sentCopy with a typed error when there is no Sent folder", async () => {
  const provider = imapProvider(config({ folders: { inbox: "INBOX", sent: null, trash: null } }), {
    openSession: () => Promise.resolve(ok(fakeSession(fakeBoxes(["INBOX"])))),
    sendSmtp: vi.fn(),
  });
  const result = await provider.sentCopy({
    providerMessageId: "x@example.com",
    signal: AbortSignal.timeout(8000),
  });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_008");
});

it("trashes both the inbox and sent sides of a thread by its root message id", async () => {
  const boxes = fakeBoxes(["INBOX", "Sent", "Trash"]);
  appendTo(boxes, "INBOX", ["Message-ID: <root@example.com>", "Subject: root"], "one");
  appendTo(
    boxes,
    "INBOX",
    ["Message-ID: <child@example.com>", "References: <root@example.com>"],
    "two",
  );
  appendTo(
    boxes,
    "Sent",
    ["Message-ID: <reply@example.com>", "References: <root@example.com>"],
    "three",
  );
  const session = fakeSession(boxes);
  const moved = vi.spyOn(session, "moveTo");
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(session)),
    sendSmtp: vi.fn(),
  });
  const result = await provider.trashThread({
    providerThreadId: "root@example.com",
    signal: AbortSignal.timeout(8000),
  });
  expect(result.ok).toBe(true);
  expect(moved).toHaveBeenCalledWith("INBOX", [1, 2], "Trash", expect.any(AbortSignal));
  expect(moved).toHaveBeenCalledWith("Sent", [1], "Trash", expect.any(AbortSignal));
});

it("refuses trash with E_IMAP_012 when the mailbox has no Trash folder", async () => {
  const boxes = fakeBoxes(["INBOX"]);
  const provider = imapProvider(
    config({ folders: { inbox: "INBOX", sent: "Sent", trash: null } }),
    {
      openSession: () => Promise.resolve(ok(fakeSession(boxes))),
      sendSmtp: vi.fn(),
    },
  );
  const result = await provider.trashThread({
    providerThreadId: "root@example.com",
    signal: AbortSignal.timeout(8000),
  });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_012");
});
