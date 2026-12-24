import { describe, expect, test } from "vitest";
import { isMailHostAllowed } from "./mailHost";

describe("isMailHostAllowed", () => {
  test("allows every host when the list is empty", () => {
    expect(isMailHostAllowed("10.0.0.5", [])).toBe(true);
  });

  test("allows only an exact host otherwise", () => {
    expect(isMailHostAllowed("imap.example.com", ["imap.example.com"])).toBe(true);
    expect(isMailHostAllowed("127.0.0.1", ["imap.example.com"])).toBe(false);
    expect(isMailHostAllowed("evilimap.example.com", ["imap.example.com"])).toBe(false);
  });

  test("a wildcard covers subdomains and nothing else", () => {
    expect(isMailHostAllowed("imap.eu.example.com", ["*.example.com"])).toBe(true);
    expect(isMailHostAllowed("example.com", ["*.example.com"])).toBe(false);
    expect(isMailHostAllowed("badexample.com", ["*.example.com"])).toBe(false);
    expect(isMailHostAllowed("example.com.evil.net", ["*.example.com"])).toBe(false);
  });
});
