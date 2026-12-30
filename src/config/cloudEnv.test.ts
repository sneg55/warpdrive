import { describe, expect, test } from "vitest";
import { internalPorts, resolveCloudEnv, visitorAddressHeader } from "./cloudEnv";
import { parseEnv } from "./env";

const KEY = Buffer.alloc(32).toString("base64");

describe("public address", () => {
  test("comes from Railway's public domain", () => {
    const env = resolveCloudEnv({ RAILWAY_PUBLIC_DOMAIN: "crm.up.railway.app" });
    expect(env.BASE_URL).toBe("https://crm.up.railway.app");
    expect(env.NEXT_PUBLIC_WS_URL).toBe("wss://crm.up.railway.app/_ws");
  });

  test("comes from Render's external URL", () => {
    const env = resolveCloudEnv({ RENDER_EXTERNAL_URL: "https://crm.onrender.com" });
    expect(env.BASE_URL).toBe("https://crm.onrender.com");
  });

  test("comes from Fly's app name", () => {
    expect(resolveCloudEnv({ FLY_APP_NAME: "crm" }).BASE_URL).toBe("https://crm.fly.dev");
  });

  test("set by hand wins, and the WebSocket address follows it", () => {
    const env = resolveCloudEnv({
      BASE_URL: "https://crm.example.com",
      RAILWAY_PUBLIC_DOMAIN: "crm.up.railway.app",
    });
    expect(env.BASE_URL).toBe("https://crm.example.com");
    expect(env.NEXT_PUBLIC_WS_URL).toBe("wss://crm.example.com/_ws");
  });

  test("left empty in a template form counts as unset", () => {
    const env = resolveCloudEnv({ BASE_URL: "", FLY_APP_NAME: "crm" });
    expect(env.BASE_URL).toBe("https://crm.fly.dev");
  });

  test("on plain http gives a plain WebSocket address", () => {
    const env = resolveCloudEnv({ BASE_URL: "http://localhost:3000" });
    expect(env.NEXT_PUBLIC_WS_URL).toBe("ws://localhost:3000/_ws");
  });

  test("a WebSocket address set by hand is kept", () => {
    const env = resolveCloudEnv({
      BASE_URL: "https://crm.example.com",
      NEXT_PUBLIC_WS_URL: "wss://ws.example.com",
    });
    expect(env.NEXT_PUBLIC_WS_URL).toBe("wss://ws.example.com");
  });

  test("stays unset when nothing names it, so the settings check can report it", () => {
    const env = resolveCloudEnv({});
    expect(env.BASE_URL).toBeUndefined();
    expect(env.NEXT_PUBLIC_WS_URL).toBeUndefined();
  });

  test("that is not a URL is passed on for the settings check to report", () => {
    const env = resolveCloudEnv({ BASE_URL: "crm.example.com" });
    expect(env.BASE_URL).toBe("crm.example.com");
    expect(env.NEXT_PUBLIC_WS_URL).toBeUndefined();
  });
});

describe("file storage", () => {
  const fly = {
    AWS_ENDPOINT_URL_S3: "https://fly.storage.tigris.dev",
    AWS_ACCESS_KEY_ID: "tid",
    AWS_SECRET_ACCESS_KEY: "tsec",
    BUCKET_NAME: "crm-files",
    AWS_REGION: "auto",
  };

  test("comes from the names Fly's storage sets", () => {
    expect(resolveCloudEnv(fly)).toMatchObject({
      S3_ENDPOINT: "https://fly.storage.tigris.dev",
      S3_ACCESS_KEY: "tid",
      S3_SECRET_KEY: "tsec",
      S3_BUCKET: "crm-files",
      S3_REGION: "auto",
    });
  });

  test("set by hand wins", () => {
    const env = resolveCloudEnv({ ...fly, S3_BUCKET: "other", S3_ACCESS_KEY: "mine" });
    expect(env).toMatchObject({ S3_BUCKET: "other", S3_ACCESS_KEY: "mine" });
  });

  test("is reached over the private network when the platform names a host and port", () => {
    const env = resolveCloudEnv({ S3_SERVER_HOSTPORT: "warpdrive-files:3900" });
    expect(env.S3_SERVER_ENDPOINT).toBe("http://warpdrive-files:3900");
  });

  test("keeps a private address set by hand", () => {
    const env = resolveCloudEnv({
      S3_SERVER_HOSTPORT: "warpdrive-files:3900",
      S3_SERVER_ENDPOINT: "http://garage:3900",
    });
    expect(env.S3_SERVER_ENDPOINT).toBe("http://garage:3900");
  });

  test("a secret key given as a file is not replaced", () => {
    const env = resolveCloudEnv({ ...fly, S3_SECRET_KEY_FILE: "/run/secrets/s3" });
    expect(env.S3_SECRET_KEY).toBeUndefined();
  });
});

describe("visitor address", () => {
  test("comes from the header Railway sets itself, because its own edge ends X-Forwarded-For", () => {
    expect(visitorAddressHeader({ RAILWAY_PUBLIC_DOMAIN: "crm.up.railway.app" })).toBe("x-real-ip");
  });

  test("follows Railway behind a custom domain too", () => {
    const raw = {
      RAILWAY_PUBLIC_DOMAIN: "crm.example.com",
      BASE_URL: "https://crm.example.com",
    };
    expect(visitorAddressHeader(raw)).toBe("x-real-ip");
  });

  test("comes from the header Render's edge sets and refuses to take from a visitor", () => {
    expect(visitorAddressHeader({ RENDER_EXTERNAL_URL: "https://crm.onrender.com" })).toBe(
      "cf-connecting-ip",
    );
  });

  test("comes from the header Fly sets itself", () => {
    expect(visitorAddressHeader({ FLY_APP_NAME: "crm" })).toBe("fly-client-ip");
  });

  test("is left to X-Forwarded-For elsewhere, where anyone could send the other header", () => {
    expect(visitorAddressHeader({ BASE_URL: "https://crm.example.com" })).toBeUndefined();
  });
});

describe("ports inside the container", () => {
  test("stay clear of the public port", () => {
    expect(internalPorts(8080)).toEqual({ app: 3100, ws: 3101 });
    expect(internalPorts(3100)).toEqual({ app: 3101, ws: 3102 });
    expect(internalPorts(3101)).toEqual({ app: 3100, ws: 3102 });
  });

  test("the WebSocket server gets its own, whatever port the platform picked", () => {
    const env = resolveCloudEnv({ PORT: "3101", BASE_URL: "https://crm.example.com" });
    expect(env.WS_LISTEN_PORT).toBe("3102");
    expect(env.WS_PUBLIC_URL).toBe("ws://127.0.0.1:3102");
  });

  test("the WebSocket server keeps 8080 outside the one-container setup", () => {
    const parsed = parseEnv(completeEnv({}));
    expect(parsed.ok && parsed.value.WS_LISTEN_PORT).toBe(8080);
  });
});

test("a Kubernetes Service named ws, which sets WS_PORT to an address, does not stop the start", () => {
  const parsed = parseEnv(completeEnv({ WS_PORT: "tcp://10.43.38.213:8080" }));
  expect(parsed).toMatchObject({ ok: true, value: { WS_LISTEN_PORT: 8080 } });
});

function completeEnv(extra: Record<string, string>): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "production",
    BASE_URL: "https://crm.example.com",
    WS_PUBLIC_URL: "ws://ws:8080",
    OIDC_ISSUER_URL: "https://id.example.com",
    OIDC_CLIENT_ID: "x",
    OIDC_CLIENT_SECRET: "x",
    OIDC_ALLOWED_GROUPS: "crm",
    DATABASE_URL: "postgres://localhost/x",
    WS_TICKET_SECRET: "x".repeat(32),
    TOKEN_ENCRYPTION_KEY: KEY,
    OAUTH_SIGNING_KEY: KEY,
    SEED_ADMIN_EMAIL: "admin@example.com",
    S3_ENDPOINT: "https://s3.example.com",
    S3_ACCESS_KEY: "x",
    S3_SECRET_KEY: "x",
    ...extra,
  };
}

test("a platform's variables plus the asked-for ones pass the settings check", () => {
  const asked = completeEnv({
    BASE_URL: "",
    WS_PUBLIC_URL: "",
    RAILWAY_PUBLIC_DOMAIN: "crm.up.railway.app",
    PORT: "8080",
  });
  const parsed = parseEnv(resolveCloudEnv(asked) as NodeJS.ProcessEnv);
  expect(parsed).toMatchObject({
    ok: true,
    value: { BASE_URL: "https://crm.up.railway.app", WS_LISTEN_PORT: 3101 },
  });
});
