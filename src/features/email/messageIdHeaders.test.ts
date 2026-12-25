import { describe, expect, it } from "vitest";
import { parseGmailMessage } from "./mimeParse";
import { parseImapSource } from "./provider/imapParse";

const SOURCE = [
  "From: Ada <ada@example.com>",
  "To: jane@acme.com",
  "Subject: Re: Hello",
  "Message-ID: <own@example.com>",
  "In-Reply-To: <parent@example.com>",
  "References: <root@example.com> <parent@example.com>",
  "",
  "hi",
].join("\r\n");

const EXPECTED = {
  messageIdHeader: "<own@example.com>",
  ancestorIdHeaders: "<parent@example.com> <root@example.com> <parent@example.com>",
};

describe("the ids a synced message carries", () => {
  it("come from the headers of a Gmail message", () => {
    const headers = SOURCE.split("\r\n")
      .filter((line) => line.includes(": "))
      .map((line) => ({
        name: line.slice(0, line.indexOf(":")),
        value: line.slice(line.indexOf(":") + 2),
      }));
    const parsed = parseGmailMessage({ id: "m1", threadId: "t1", payload: { headers } } as never);
    expect(parsed).toMatchObject(EXPECTED);
  });

  it("come from the headers of an IMAP message", async () => {
    const source = Buffer.from(SOURCE);
    const parsed = await parseImapSource({ folder: "INBOX", uidValidity: "1", uid: 1, source });
    expect(parsed).toMatchObject(EXPECTED);
  });
});
