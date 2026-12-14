import { expect, it, vi } from "vitest";
import { imapReplyHeaders, imapThreadId, parseImapSource, tryParseImapSource } from "./imapParse";

function raw(headers: string[], body: string): Buffer {
  return Buffer.from([...headers, "", body].join("\r\n"), "utf8");
}

const Multipart = [
  "From: Alice Smith <alice@example.com>",
  "To: bob@example.com, carol@example.com",
  "Cc: dave@example.com",
  "Subject: Quarterly update",
  "Date: Mon, 07 Apr 2025 10:00:00 +0000",
  "Message-ID: <m1@example.com>",
  "References: <root@example.com> <m0@example.com>",
  "MIME-Version: 1.0",
  'Content-Type: multipart/mixed; boundary="BOUND"',
  "",
  "--BOUND",
  "Content-Type: text/plain; charset=utf-8",
  "",
  "The numbers are in.",
  "--BOUND",
  'Content-Type: application/pdf; name="report.pdf"',
  'Content-Disposition: attachment; filename="report.pdf"',
  "Content-Transfer-Encoding: base64",
  "",
  "aGVsbG8gd29ybGQh",
  "--BOUND--",
].join("\r\n");

it("uses the bare message id as the provider message id", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 7,
    source: raw(["Message-ID: <m1@example.com>"], "hi"),
  });
  expect(parsed.providerMessageId).toBe("m1@example.com");
});

it("falls back to a folder-scoped id when the message has no message id", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 7,
    source: raw(["Subject: no id"], "hi"),
  });
  expect(parsed.providerMessageId).toBe("INBOX/5/7");
});

it("threads on the root of the references chain", () => {
  expect(
    imapThreadId({
      messageId: "m1@example.com",
      references: "<root@example.com> <m0@example.com>",
    }),
  ).toBe("root@example.com");
});

it("threads on in-reply-to when references are absent", () => {
  expect(imapThreadId({ messageId: "m1@example.com", inReplyTo: "<parent@example.com>" })).toBe(
    "parent@example.com",
  );
});

it("opens its own thread without threading headers", () => {
  expect(imapThreadId({ messageId: "m1@example.com" })).toBe("m1@example.com");
});

it("maps a multipart message onto the parsed shape", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 7,
    source: Buffer.from(Multipart, "utf8"),
  });
  expect(parsed).toMatchObject({
    providerMessageId: "m1@example.com",
    threadId: "root@example.com",
    fromEmail: "alice@example.com",
    fromName: "Alice Smith",
    toEmails: ["bob@example.com", "carol@example.com"],
    ccEmails: ["dave@example.com"],
    subject: "Quarterly update",
    snippet: "The numbers are in.",
    bodyText: "The numbers are in.",
    bodyHtml: null,
    sentAt: new Date("2025-04-07T10:00:00.000Z"),
    participants: ["alice@example.com", "bob@example.com", "carol@example.com", "dave@example.com"],
    providerFolder: "INBOX",
    providerUid: 7,
  });
  expect(parsed.attachments).toEqual([
    {
      filename: "report.pdf",
      mimeType: "application/pdf",
      sizeBytes: 12,
      providerAttachmentId: "1",
    },
  ]);
});

it("numbers attachments sequentially across a message", async () => {
  const twoFiles = Multipart.replace(
    "--BOUND--",
    [
      "--BOUND",
      'Content-Type: text/plain; name="notes.txt"',
      'Content-Disposition: attachment; filename="notes.txt"',
      "",
      "abc",
      "--BOUND--",
    ].join("\r\n"),
  );
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 8,
    source: Buffer.from(twoFiles, "utf8"),
  });
  expect(parsed.attachments.map((a) => a.providerAttachmentId)).toEqual(["1", "2"]);
  expect(parsed.attachments.map((a) => a.filename)).toEqual(["report.pdf", "notes.txt"]);
});

it("keeps html bodies and drops the text snippet to the html", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 9,
    source: raw(
      [
        "From: a@example.com",
        "To: b@example.com",
        "Subject: html",
        "Date: Mon, 07 Apr 2025 10:00:00 +0000",
        "MIME-Version: 1.0",
        "Content-Type: text/html; charset=utf-8",
      ],
      "<p>Hello <b>world</b></p>",
    ),
  });
  expect(parsed.bodyHtml).toBe("<p>Hello <b>world</b></p>\n");
  expect(parsed.bodyText).toBeNull();
  expect(parsed.snippet).toBe("Hello world");
});

it("tolerates an unparseable date", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 10,
    source: raw(["Date: not a date"], "hi"),
  });
  expect(parsed.sentAt).toBeNull();
});

it("defaults the sender when the from header is missing", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 11,
    source: raw(["To: b@example.com"], "hi"),
  });
  expect(parsed.fromEmail).toBe("");
  expect(parsed.fromName).toBeNull();
  expect(parsed.participants).toEqual(["b@example.com"]);
});

it("keeps the references chain and in-reply-to for later replies", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 12,
    source: raw(
      [
        "Message-ID: <child@example.com>",
        "In-Reply-To: <parent@example.com>",
        "References: <root@example.com> <parent@example.com>",
      ],
      "hi",
    ),
  });
  expect(parsed.providerReferences).toBe("<root@example.com> <parent@example.com>");
  expect(parsed.providerInReplyTo).toBe("<parent@example.com>");
});

it("leaves the threading columns empty when the message has no such headers", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "5",
    uid: 13,
    source: raw(["Message-ID: <solo@example.com>"], "hi"),
  });
  expect(parsed.providerReferences).toBeNull();
  expect(parsed.providerInReplyTo).toBeNull();
});

it("builds reply headers from the parent chain", () => {
  expect(
    imapReplyHeaders({
      parentMessageId: "parent@example.com",
      parentReferences: "<root@example.com> <parent@example.com>",
    }),
  ).toEqual({
    inReplyTo: "<parent@example.com>",
    references: "<root@example.com> <parent@example.com>",
  });
});

it("appends the parent to the chain when the stored chain stops short", () => {
  expect(
    imapReplyHeaders({
      parentMessageId: "parent@example.com",
      parentReferences: "<root@example.com>",
    }),
  ).toEqual({
    inReplyTo: "<parent@example.com>",
    references: "<root@example.com> <parent@example.com>",
  });
});

it("starts the references chain at the parent when no chain was stored", () => {
  expect(
    imapReplyHeaders({ parentMessageId: "parent@example.com", parentReferences: null }),
  ).toEqual({
    inReplyTo: "<parent@example.com>",
    references: "<parent@example.com>",
  });
});

it("returns null for an unparseable message so the caller can move past it", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    const parsed = await tryParseImapSource(
      {
        folder: "INBOX",
        uidValidity: "7",
        uid: 3,
        source: Buffer.from("broken", "utf8"),
      },
      AbortSignal.timeout(1000),
      () => Promise.reject(new Error("bad message")),
    );
    expect(parsed).toBeNull();
    expect(warn).toHaveBeenCalledWith("[imap] skipping unparseable message", {
      folder: "INBOX",
      uid: 3,
      name: "Error",
    });
  } finally {
    warn.mockRestore();
  }
});

it("rethrows a parse failure when the operation was aborted", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    tryParseImapSource(
      {
        folder: "INBOX",
        uidValidity: "7",
        uid: 3,
        source: Buffer.from("broken", "utf8"),
      },
      controller.signal,
      () => Promise.reject(new Error("bad message")),
    ),
  ).rejects.toThrow("bad message");
});
