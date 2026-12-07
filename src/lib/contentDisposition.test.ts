import { describe, expect, it } from "vitest";
import { attachmentDisposition } from "./contentDisposition";

describe("attachmentDisposition", () => {
  it("builds a header a Response accepts for a filename with an em dash", () => {
    const value = attachmentDisposition("Q4 plan — final.pdf");
    expect(() => new Headers({ "content-disposition": value })).not.toThrow();
  });

  it("builds a header a Response accepts for a Cyrillic filename", () => {
    const value = attachmentDisposition("Договор.pdf");
    expect(() => new Headers({ "content-disposition": value })).not.toThrow();
  });

  it("carries the exact UTF-8 name in filename*", () => {
    const value = attachmentDisposition("Договор — v2.pdf");
    const encoded = /filename\*=UTF-8''(\S+)/.exec(value)?.[1] ?? "";
    expect(decodeURIComponent(encoded)).toBe("Договор — v2.pdf");
  });

  it("gives an ASCII-only fallback filename for clients without filename*", () => {
    const value = attachmentDisposition("Q4 plan — final.pdf");
    expect(value).toContain('filename="Q4 plan _ final.pdf"');
  });

  it("keeps a plain ASCII name as is", () => {
    expect(attachmentDisposition("report.pdf")).toBe(
      "attachment; filename=\"report.pdf\"; filename*=UTF-8''report.pdf",
    );
  });

  it("strips quotes, backslashes and control characters from the fallback", () => {
    const value = attachmentDisposition('a"b\\c\r\nd.txt');
    expect(value.startsWith('attachment; filename="abcd.txt";')).toBe(true);
  });

  it("percent-encodes characters RFC 5987 does not allow bare in filename*", () => {
    const value = attachmentDisposition("it's (1) *draft*.pdf");
    expect(value).toContain("filename*=UTF-8''it%27s%20%281%29%20%2Adraft%2A.pdf");
  });
});
