import { describe, expect, it } from "vitest";
import { buildMime, deriveMessageId, stripBccHeader, toRawBase64 } from "./mime";

describe("deriveMessageId", () => {
  it("derives a deterministic account-scoped Message-ID", () => {
    const id = deriveMessageId({
      accountId: "acc-1",
      idempotencyKey: "key-1",
      domain: "gunsnation.com",
    });
    expect(id).toBe("<acc-1.key-1@gunsnation.com>");
  });

  it("is stable for the same inputs and distinct for a different idempotencyKey", () => {
    const base = { accountId: "acc-1", domain: "gunsnation.com" };
    const a = deriveMessageId({ ...base, idempotencyKey: "key-1" });
    const b = deriveMessageId({ ...base, idempotencyKey: "key-1" });
    const c = deriveMessageId({ ...base, idempotencyKey: "key-2" });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("neutralizes a header-injection attempt in the idempotencyKey (no CRLF leaks)", () => {
    const id = deriveMessageId({
      accountId: "acc-1",
      idempotencyKey: "k\r\nBcc: evil@x.com",
      domain: "gunsnation.com",
    });
    expect(id).not.toContain("\r");
    expect(id).not.toContain("\n");
    expect(id).not.toContain(" ");
    expect(id).not.toContain("Bcc:");
    expect(id.startsWith("<")).toBe(true);
    expect(id.endsWith(">")).toBe(true);
    expect(id.split("@")).toHaveLength(2);
  });
});

describe("buildMime", () => {
  it("uses CRLF line endings and a MIME-Version header", () => {
    const mime = buildMime({
      from: "me@x.com",
      to: ["you@y.com"],
      subject: "Hi",
      html: "<p>hi</p>",
      messageId: "<acc-1.key-1@gunsnation.com>",
    });
    expect(mime).toContain("\r\n");
    expect(mime).not.toMatch(/[^\r]\n/);
    expect(mime).toContain("MIME-Version: 1.0");
  });

  it("includes threading headers and the fixed Message-ID", () => {
    const mime = buildMime({
      from: "me@x.com",
      to: ["you@y.com"],
      subject: "Re: hi",
      html: "<p>hi</p>",
      messageId: "<acc-1.key-1@gunsnation.com>",
      inReplyTo: "<orig@y.com>",
      references: "<orig@y.com>",
    });
    expect(mime).toContain("Message-ID: <acc-1.key-1@gunsnation.com>");
    expect(mime).toContain("In-Reply-To: <orig@y.com>");
    expect(mime).toContain("References: <orig@y.com>");
  });

  it("emits a multipart/alternative with text part before html when both are present", () => {
    const mime = buildMime({
      from: "me@x.com",
      to: ["you@y.com"],
      subject: "Hi",
      html: "<p>hi</p>",
      text: "hi",
      messageId: "<m@x.com>",
    });
    expect(mime).toContain("multipart/alternative");
    const boundaryMatch = mime.match(/boundary="([^"]+)"/);
    expect(boundaryMatch).not.toBeNull();
    const boundary = boundaryMatch?.[1] ?? "";
    expect(boundary.length).toBeGreaterThan(0);
    expect("hi".includes(boundary)).toBe(false);
    const textIdx = mime.indexOf("text/plain");
    const htmlIdx = mime.indexOf("text/html");
    expect(textIdx).toBeGreaterThan(-1);
    expect(htmlIdx).toBeGreaterThan(textIdx);
  });

  it("emits a single text/html part when no text body is given", () => {
    const mime = buildMime({
      from: "me@x.com",
      to: ["you@y.com"],
      subject: "Hi",
      html: "<p>hi</p>",
      messageId: "<m@x.com>",
    });
    expect(mime).toContain("Content-Type: text/html");
    expect(mime).not.toContain("multipart/alternative");
  });

  it("neutralizes header injection in subject, from, to, and cc (no extra header line)", () => {
    const mime = buildMime({
      from: "me@x.com\r\nBcc: evil@x.com",
      to: ["you@y.com\r\nX-Injected: 1"],
      cc: ["c@y.com\r\nX-Cc-Injected: 1"],
      subject: "Hi\r\nX-Subject-Injected: 1",
      html: "<p>hi</p>",
      messageId: "<m@x.com>",
    });
    expect(mime).not.toMatch(/\r\nBcc:/);
    expect(mime).not.toMatch(/\r\nX-Injected:/);
    expect(mime).not.toMatch(/\r\nX-Cc-Injected:/);
    expect(mime).not.toMatch(/\r\nX-Subject-Injected:/);
    const headerBlock = mime.split("\r\n\r\n")[0] ?? "";
    const names = headerBlock
      .split("\r\n")
      .filter((l) => /^[A-Za-z-]+:/.test(l))
      .map((l) => l.slice(0, l.indexOf(":")));
    expect(names.sort()).toEqual(
      [
        "Cc",
        "Content-Transfer-Encoding",
        "Content-Type",
        "From",
        "MIME-Version",
        "Message-ID",
        "Subject",
        "To",
      ].sort(),
    );
  });

  it("RFC 2047 encodes a subject containing non-ASCII", () => {
    const mime = buildMime({
      from: "me@x.com",
      to: ["you@y.com"],
      subject: "Posprzątać 你好",
      html: "<p>hi</p>",
      messageId: "<m@x.com>",
    });
    const subjectLine = mime.split("\r\n").find((l) => l.startsWith("Subject:")) ?? "";
    expect(subjectLine).toMatch(/=\?UTF-8\?[BQ]\?/i);
    const allAscii = [...subjectLine].every((ch) => ch.charCodeAt(0) < 128);
    expect(allAscii).toBe(true);
  });
});

describe("buildMime Content-Disposition filename escaping (RFC 2183)", () => {
  function getDispositionLine(mime: string): string {
    return mime.split("\r\n").find((l) => l.startsWith("Content-Disposition:")) ?? "";
  }

  it("passes a plain filename through unchanged", () => {
    const mime = buildMime({
      from: "a@x.com",
      to: ["b@x.com"],
      subject: "s",
      html: "<p>h</p>",
      messageId: "<m@x.com>",
      attachments: [
        { filename: "report.pdf", contentType: "application/pdf", bytes: Buffer.from("x") },
      ],
    });
    const line = getDispositionLine(mime);
    expect(line).toContain('filename="report.pdf"');
  });

  it("backslash-escapes double-quotes inside the filename so the MIME is well-formed", () => {
    const mime = buildMime({
      from: "a@x.com",
      to: ["b@x.com"],
      subject: "s",
      html: "<p>h</p>",
      messageId: "<m@x.com>",
      attachments: [
        { filename: 'evil"name.pdf', contentType: "application/pdf", bytes: Buffer.from("x") },
      ],
    });
    const line = getDispositionLine(mime);
    expect(line).not.toMatch(/filename="[^\\]"/);
    expect(line).toContain('\\"');
  });

  it("strips CR/LF and other control chars from the filename (header-injection defence)", () => {
    const mime = buildMime({
      from: "a@x.com",
      to: ["b@x.com"],
      subject: "s",
      html: "<p>h</p>",
      messageId: "<m@x.com>",
      attachments: [
        {
          filename: "inject\r\nX-Evil: hdr\r\nresume.pdf",
          contentType: "application/pdf",
          bytes: Buffer.from("x"),
        },
      ],
    });
    expect(mime).not.toMatch(/\r\nX-Evil:/);
    const line = getDispositionLine(mime);
    expect(line).toContain("Content-Disposition: attachment");
  });
});

describe("toRawBase64", () => {
  it("round-trips: decoding base64url yields the original mime", () => {
    const original = "Subject: x\r\n\r\nbody";
    const raw = toRawBase64(original);
    expect(raw).not.toMatch(/[+/=]/);
    expect(Buffer.from(raw, "base64url").toString("utf8")).toBe(original);
  });
});

describe("stripBccHeader", () => {
  it("removes the Bcc header and its folded continuation lines while keeping every other byte", () => {
    const raw = Buffer.from(
      [
        "From: me@x.com",
        "To: you@y.com",
        "Bcc: secret@x.com,",
        " hidden@x.com",
        "Cc: carol@y.com",
        "Subject: Hi",
        "",
        "body line",
      ].join("\r\n"),
      "utf8",
    );
    expect(stripBccHeader(raw).toString("utf8")).toBe(
      ["From: me@x.com", "To: you@y.com", "Cc: carol@y.com", "Subject: Hi", "", "body line"].join(
        "\r\n",
      ),
    );
  });

  it("leaves a message without Bcc byte-identical", () => {
    const raw = Buffer.from("From: a@x.com\r\nTo: b@x.com\r\n\r\nbody", "utf8");
    expect(stripBccHeader(raw).equals(raw)).toBe(true);
  });

  it("matches the Bcc header case-insensitively", () => {
    const raw = Buffer.from("From: a@x.com\r\nBCC: secret@x.com\r\n\r\nbody", "utf8");
    expect(stripBccHeader(raw).toString("utf8")).toBe("From: a@x.com\r\n\r\nbody");
  });

  it("preserves non-ASCII body bytes outside UTF-8", () => {
    const body = Buffer.from([0xff, 0xfe, 0x00, 0x80]);
    const raw = Buffer.concat([
      Buffer.from("From: a@x.com\r\nBcc: secret@x.com\r\n\r\n", "utf8"),
      body,
    ]);
    const stripped = stripBccHeader(raw);
    expect(stripped.subarray(stripped.length - body.length).equals(body)).toBe(true);
    expect(stripped.toString("utf8")).not.toContain("Bcc:");
  });
});
