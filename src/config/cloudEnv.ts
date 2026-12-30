export type RawEnv = Record<string, string | undefined>;

const DEFAULT_PUBLIC_PORT = 3000;
const DATABASE_POOL_MAX = "5";
const INTERNAL_PORTS = [3100, 3101, 3102];

export const WS_PATH = "/_ws";

const FLY_STORAGE_NAMES = {
  S3_ENDPOINT: "AWS_ENDPOINT_URL_S3",
  S3_ACCESS_KEY: "AWS_ACCESS_KEY_ID",
  S3_SECRET_KEY: "AWS_SECRET_ACCESS_KEY",
  S3_BUCKET: "BUCKET_NAME",
  S3_REGION: "AWS_REGION",
} as const;

function withoutEmpty(raw: RawEnv): RawEnv {
  return Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== ""));
}

export function publicPort(raw: RawEnv): number {
  return Number(withoutEmpty(raw).PORT ?? DEFAULT_PUBLIC_PORT);
}

export function internalPorts(taken: number): { app: number; ws: number } {
  const [app = 0, ws = 0] = INTERNAL_PORTS.filter((port) => port !== taken);
  return { app, ws };
}

function platformAddress(set: RawEnv): string | undefined {
  if (set.RAILWAY_PUBLIC_DOMAIN !== undefined) return `https://${set.RAILWAY_PUBLIC_DOMAIN}`;
  if (set.RENDER_EXTERNAL_URL !== undefined) return set.RENDER_EXTERNAL_URL;
  if (set.FLY_APP_NAME !== undefined) return `https://${set.FLY_APP_NAME}.fly.dev`;
  return undefined;
}

export function visitorAddressHeader(raw: RawEnv): string | undefined {
  const set = withoutEmpty(raw);
  if (set.RAILWAY_PUBLIC_DOMAIN !== undefined) return "x-real-ip";
  if (set.RENDER_EXTERNAL_URL !== undefined) return "cf-connecting-ip";
  if (set.FLY_APP_NAME !== undefined) return "fly-client-ip";
  return undefined;
}

function privateStorageAddress(set: RawEnv): string | undefined {
  return set.S3_SERVER_HOSTPORT === undefined ? undefined : `http://${set.S3_SERVER_HOSTPORT}`;
}

function webSocketAddress(baseUrl: string | undefined): string | undefined {
  if (baseUrl === undefined || !URL.canParse(baseUrl)) return undefined;
  const { protocol, host } = new URL(baseUrl);
  return `${protocol === "https:" ? "wss" : "ws"}://${host}${WS_PATH}`;
}

export function resolveCloudEnv(raw: RawEnv): RawEnv {
  const set = withoutEmpty(raw);
  const out: RawEnv = { ...set };
  const fillIn = (name: string, value: string | undefined) => {
    if (set[name] === undefined && set[`${name}_FILE`] === undefined) out[name] = value;
  };

  fillIn("BASE_URL", platformAddress(set));
  fillIn("NEXT_PUBLIC_WS_URL", webSocketAddress(out.BASE_URL));
  for (const [ours, theirs] of Object.entries(FLY_STORAGE_NAMES)) fillIn(ours, set[theirs]);

  fillIn("S3_SERVER_ENDPOINT", privateStorageAddress(set));
  fillIn("DATABASE_POOL_MAX", DATABASE_POOL_MAX);

  const { ws } = internalPorts(publicPort(set));
  out.WS_LISTEN_PORT = String(ws);
  out.WS_PUBLIC_URL = `ws://127.0.0.1:${ws}`;
  return out;
}
