import { describe, expect, test } from "vitest";
import { resolveCloudEnv } from "./cloudEnv";
import { parseEnv } from "./env";

const base = {
  NODE_ENV: "test",
  OIDC_ISSUER_URL: "https://id.example.com",
  OIDC_CLIENT_ID: "x",
  OIDC_CLIENT_SECRET: "x",
  OIDC_ALLOWED_GROUPS: "crm",
  BASE_URL: "https://app.example.com",
  DATABASE_URL: "postgres://localhost/x",
  WS_TICKET_SECRET: "a".repeat(32),
  WS_PUBLIC_URL: "ws://ws:8080",
  S3_ENDPOINT: "https://s3.example.com",
  S3_ACCESS_KEY: "x",
  S3_SECRET_KEY: "x",
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
  MCP_ENABLED: "false",
} as NodeJS.ProcessEnv;

const SMALLEST_FLY_DATABASE_FREE_CONNECTIONS = 33;
const POOLS_IN_ONE_CONTAINER = 5;
const LISTEN_CONNECTIONS = 1;

function poolSize(raw: NodeJS.ProcessEnv): number | undefined {
  const parsed = parseEnv(raw);
  return parsed.ok ? parsed.value.DATABASE_POOL_MAX : undefined;
}

describe("database connections per pool", () => {
  test("stay at 10 for the Compose and Kubernetes setups", () => {
    expect(poolSize(base)).toBe(10);
  });

  test("fit the smallest Fly database when everything runs in one container", () => {
    const size = poolSize(resolveCloudEnv(base) as NodeJS.ProcessEnv) ?? Number.NaN;
    expect(size * POOLS_IN_ONE_CONTAINER + LISTEN_CONNECTIONS).toBeLessThanOrEqual(
      SMALLEST_FLY_DATABASE_FREE_CONNECTIONS,
    );
  });

  test("can be raised by hand for a larger database", () => {
    const raw = resolveCloudEnv({ ...base, DATABASE_POOL_MAX: "20" });
    expect(poolSize(raw as NodeJS.ProcessEnv)).toBe(20);
  });
});
