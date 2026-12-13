import { describe, expect, it } from "vitest";
import { sanitizeParsedMessage, stripNul } from "./messageSanitize";
import type { ParsedMessage } from "./mimeParse";

function parsed(over: Partial<ParsedMessage> = {}): ParsedMessage {
  return {
    providerMessageId: "m1@example.com",
    threadId: "m1@example.com",
    fromEmail: "jane@example.com",
    fromName: "Jane",
    toEmails: ["o@gunsnation.com"],
    ccEmails: [],
    subject: "Hello",
    snippet: "hi",
    bodyHtml: "<p>hi</p>",
    bodyText: "hi",
    sentAt: new Date("2026-11-01T10:00:00Z"),
    participants: ["jane@example.com", "o@gunsnation.com"],
    attachments: [],
    ...over,
  };
}

describe("stripNul", () => {
  it("removes NUL bytes and keeps the surrounding text", () => {
    expect(stripNul("before\u0000after")).toBe("beforeafter");
  });
});

describe("sanitizeParsedMessage", () => {
  it("removes NUL from every text field before it reaches the database", () => {
    const result = sanitizeParsedMessage(
      parsed({
        providerMessageId: "m\u00001@example.com",
        threadId: "t\u00001",
        fromEmail: "jane\u0000@example.com",
        fromName: "Ja\u0000ne",
        toEmails: ["to\u0000@example.com"],
        ccEmails: ["cc\u0000@example.com"],
        subject: "Sub\u0000ject",
        snippet: "snip\u0000pet",
        bodyHtml: "<p>bo\u0000dy</p>",
        bodyText: "bo\u0000dy",
        participants: ["part\u0000@example.com"],
        providerFolder: "IN\u0000BOX",
        providerReferences: "<root\u0000@example.com>",
        providerInReplyTo: "<parent\u0000@example.com>",
        attachments: [
          {
            filename: "in\u0000voice.pdf",
            mimeType: "application/\u0000pdf",
            sizeBytes: 1,
            providerAttachmentId: "a\u00001",
          },
        ],
      }),
    );

    expect(JSON.stringify(result)).not.toContain("\\u0000");
    expect(result).toMatchObject({
      providerMessageId: "m1@example.com",
      threadId: "t1",
      fromEmail: "jane@example.com",
      fromName: "Jane",
      toEmails: ["to@example.com"],
      ccEmails: ["cc@example.com"],
      subject: "Subject",
      snippet: "snippet",
      bodyHtml: "<p>body</p>",
      bodyText: "body",
      participants: ["part@example.com"],
      providerFolder: "INBOX",
      providerReferences: "<root@example.com>",
      providerInReplyTo: "<parent@example.com>",
    });
    expect(result.attachments[0]).toMatchObject({
      filename: "invoice.pdf",
      mimeType: "application/pdf",
      providerAttachmentId: "a1",
    });
  });
});
