import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const REQUIRED = [
  "GOOGLE_OAUTH_CLIENT_ID",
  "GOOGLE_OAUTH_CLIENT_SECRET",
  "GOOGLE_WORKSPACE_DOMAIN",
  "GOOGLE_SIGNIN_ENABLED",
  "OIDC_ISSUER_URL",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "OIDC_ALLOWED_GROUPS",
  "AVATAR_GRAVATAR_ENABLED",
  "VIDEO_CALL_LINK_BASE",
  "IMAP_ALLOWED_HOSTS",
  "BASE_URL",
  "DATABASE_URL",
  "WS_TICKET_SECRET",
  "WS_PUBLIC_URL",
  "S3_ENDPOINT",
  "S3_ACCESS_KEY",
  "S3_SECRET_KEY",
  "S3_BUCKET",
  "S3_REGION",
  "GARAGE_RPC_SECRET",
  "MAX_FILE_BYTES",
  "TOKEN_ENCRYPTION_KEY",
  "BASE_CURRENCY",
  "SEED_ADMIN_EMAIL",
  "ALLOW_FIRST_LOGIN_ADMIN",
];

describe(".env.example", () => {
  const text = readFileSync(".env.example", "utf8");
  test("lists every required key", () => {
    for (const key of REQUIRED) expect(text, `missing ${key}`).toContain(`${key}=`);
  });
  test("contains no real secret values (keys are empty or placeholder)", () => {
    const secretLine = text.split("\n").find((l) => l.startsWith("TOKEN_ENCRYPTION_KEY="));
    expect(secretLine).toBe("TOKEN_ENCRYPTION_KEY=");
  });
  test("no longer documents the retired MINIO_* names", () => {
    expect(text).not.toMatch(/^MINIO_/m);
  });
});
