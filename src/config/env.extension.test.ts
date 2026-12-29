import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { z } from "zod";
import type { extensionEnvShape, extensionSecretFileVars } from "@/extensions/server/env";
import type { Env, ReservedEnvName } from "./env";

interface InstalledEnv {
  extensionEnvShape: Record<string, z.ZodType>;
  extensionSecretFileVars: string[];
}

async function loadEnvWith(installed: InstalledEnv) {
  vi.doMock("@/extensions/server/env", () => installed);
  return import("./env");
}

const RAW = {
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

const PARCEL_ENV = {
  extensionEnvShape: {
    PARCEL_API_URL: z.url().default("https://parcels.example.com"),
    PARCEL_API_TOKEN: z.string().default(""),
  },
  extensionSecretFileVars: ["PARCEL_API_TOKEN"],
};

beforeEach(() => {
  vi.resetModules();
  vi.unstubAllEnvs();
});

describe("extension env variables", () => {
  it("are parsed next to the core ones", async () => {
    const { parseEnv } = await loadEnvWith(PARCEL_ENV);
    const result = parseEnv({ ...RAW, PARCEL_API_URL: "https://p.example.com" });
    expect(result).toMatchObject({
      ok: true,
      value: {
        PARCEL_API_URL: "https://p.example.com",
        PARCEL_API_TOKEN: "",
        BASE_URL: RAW.BASE_URL,
      },
    });
  });

  it("read a declared secret from its _FILE path", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wd-extension-env-"));
    const file = join(dir, "token");
    writeFileSync(file, "from-file\n", "utf8");
    const { parseEnv } = await loadEnvWith(PARCEL_ENV);
    const result = parseEnv({ ...RAW, PARCEL_API_TOKEN_FILE: file });
    rmSync(dir, { recursive: true, force: true });
    expect(result).toMatchObject({ ok: true, value: { PARCEL_API_TOKEN: "from-file" } });
  });

  it("stop startup when a value is invalid, naming the variable", async () => {
    vi.stubEnv("PARCEL_API_URL", "not a url");
    await expect(loadEnvWith(PARCEL_ENV)).rejects.toThrow(/Invalid environment: PARCEL_API_URL/);
  });

  it.each([
    "BASE_URL",
    "MINIO_ENDPOINT",
    "DATABASE_URL_FILE",
    "MINIO_SECRET_KEY_FILE",
  ])("stop startup when they redeclare %s, which core reads", async (name) => {
    const installed = { extensionEnvShape: { [name]: z.any() }, extensionSecretFileVars: [] };
    await expect(loadEnvWith(installed)).rejects.toThrow(
      new RegExp(`Invalid environment: ${name}: .*extension`),
    );
  });

  it("stop startup when one is the _FILE companion of a secret the extension lists", async () => {
    const installed = {
      extensionEnvShape: { ...PARCEL_ENV.extensionEnvShape, PARCEL_API_TOKEN_FILE: z.any() },
      extensionSecretFileVars: ["PARCEL_API_TOKEN"],
    };
    await expect(loadEnvWith(installed)).rejects.toThrow(
      /Invalid environment: PARCEL_API_TOKEN_FILE: .*extension/,
    );
  });

  it("cannot take a reserved name without a type error", () => {
    expectTypeOf<
      "BASE_URL" | "MINIO_ENDPOINT" | "DATABASE_URL_FILE" | "MINIO_SECRET_KEY_FILE"
    >().toExtend<ReservedEnvName>();
    type ExtensionFileName = `${(typeof extensionSecretFileVars)[number]}_FILE`;
    expectTypeOf<Exclude<ExtensionFileName, ReservedEnvName>>().toBeNever();
    expectTypeOf<Extract<"NO_SUCH_VARIABLE", ReservedEnvName>>().toBeNever();
  });

  it("keep the env type narrow, so an undeclared variable is a type error", () => {
    expectTypeOf<Env>().not.toBeAny();
    expectTypeOf<Env["MCP_ENABLED"]>().toEqualTypeOf<boolean>();
    expectTypeOf<Extract<"NO_SUCH_VARIABLE", keyof Env>>().toBeNever();
    expectTypeOf<Exclude<keyof typeof extensionEnvShape, keyof Env>>().toBeNever();
  });
});
