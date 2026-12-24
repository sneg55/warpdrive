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

const parse = (value: string) => parseEnv({ ...base, VIDEO_CALL_LINK_BASE: value });

describe("VIDEO_CALL_LINK_BASE", () => {
  test("is unset when empty", () => {
    const result = parse("");
    expect(result.ok && result.value.VIDEO_CALL_LINK_BASE).toBeUndefined();
  });

  test("keeps a web address", () => {
    const result = parse("https://meet.example.com");
    expect(result.ok && result.value.VIDEO_CALL_LINK_BASE).toBe("https://meet.example.com");
  });

  test("refuses any other scheme", () => {
    expect(parse("javascript:alert(1)").ok).toBe(false);
  });
});
