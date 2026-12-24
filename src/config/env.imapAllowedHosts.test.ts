import { describe, expect, test } from "vitest";
import { parseEnv } from "./env";

const base = {
  NODE_ENV: "test",
  BASE_URL: "https://app.example.com",
  DATABASE_URL: "postgres://localhost/x",
  WS_TICKET_SECRET: "a".repeat(32),
  WS_PUBLIC_URL: "ws://ws:8080",
  S3_ENDPOINT: "https://s3.example.com",
  S3_ACCESS_KEY: "x",
  S3_SECRET_KEY: "x",
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
  OAUTH_SIGNING_KEY: Buffer.alloc(32).toString("base64"),
} as NodeJS.ProcessEnv;

const parse = (value: string | undefined) =>
  parseEnv(value === undefined ? base : { ...base, IMAP_ALLOWED_HOSTS: value });

describe("IMAP_ALLOWED_HOSTS", () => {
  test("is an empty list when unset or empty", () => {
    for (const value of [undefined, "", " "]) {
      const result = parse(value);
      expect(result.ok && result.value.IMAP_ALLOWED_HOSTS).toEqual([]);
    }
  });

  test("reads a comma-separated list, ignoring case and spaces", () => {
    const result = parse(" IMAP.example.com, *.Mail.example.org ,10.0.0.5,");
    expect(result.ok && result.value.IMAP_ALLOWED_HOSTS).toEqual([
      "imap.example.com",
      "*.mail.example.org",
      "10.0.0.5",
    ]);
  });

  test("refuses an entry that could never match a host, so a typo stops the app at startup", () => {
    for (const value of ["imap.example.com:993", "imaps://imap.example.com", "a.com/x", "*"]) {
      const result = parse(value);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("IMAP_ALLOWED_HOSTS");
    }
  });
});
