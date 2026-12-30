import { once } from "node:events";
import {
  internalPorts,
  publicPort,
  resolveCloudEnv,
  visitorAddressHeader,
} from "@/config/cloudEnv";
import { allowBrowserUploads } from "@/features/files/bucketCors";
import { createFrontDoor } from "@/server/cloud/frontDoor";
import { runToCompletion, superviseUntilExit } from "@/server/cloud/supervisor";

const STOP_GRACE_MS = 8_000;
const UPLOAD_SETUP = {
  quickAttempts: 30,
  quickDelayMs: 2_000,
  slowDelayMs: 60_000,
  attemptTimeoutMs: 10_000,
};

function fillEnvironment(): void {
  const resolved = resolveCloudEnv(process.env);
  for (const name of Object.keys(process.env)) {
    if (resolved[name] === undefined) delete process.env[name];
  }
  for (const [name, value] of Object.entries(resolved)) {
    if (value !== undefined) process.env[name] = value;
  }
}

async function openUploads(signal: AbortSignal): Promise<void> {
  const { env } = await import("@/config/env");
  const { buildS3Client } = await import("@/features/files/storage");
  await allowBrowserUploads(
    buildS3Client(env.S3_SERVER_ENDPOINT),
    { bucket: env.S3_BUCKET, origin: new URL(env.BASE_URL).origin, ...UPLOAD_SETUP },
    (error) => {
      console.error(`file uploads do not work yet: could not set CORS on the bucket: ${error}`);
    },
    signal,
  );
  console.warn(`file uploads allowed from ${env.BASE_URL}`);
}

async function main(signal: AbortSignal): Promise<number> {
  fillEnvironment();
  try {
    await import("@/config/env");
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    return 1;
  }

  const env = { ...process.env };
  const migrated = await runToCompletion(
    { name: "migrate", args: ["dist/migrate.mjs"], env },
    signal,
  );
  if (signal.aborted) return 0;
  if (!migrated.ok) {
    console.error(migrated.error);
    return 1;
  }

  const port = publicPort(env);
  const ports = internalPorts(port);
  await once(
    createFrontDoor({ ...ports, visitorHeader: visitorAddressHeader(env) }).listen(port),
    "listening",
  );
  console.warn(`listening on :${port}`);

  openUploads(signal).catch((cause: unknown) => {
    if (!signal.aborted) console.error("file uploads will fail", cause);
  });

  const next = ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1"];
  const { exitCode } = await superviseUntilExit(
    [
      { name: "app", args: [...next, "--port", String(ports.app)], env },
      { name: "ws", args: ["dist/ws.mjs"], env },
      { name: "worker", args: ["dist/worker.mjs"], env },
    ],
    { stopGraceMs: STOP_GRACE_MS },
    signal,
  );
  return exitCode;
}

const stop = new AbortController();
process.on("SIGTERM", () => stop.abort());
process.on("SIGINT", () => stop.abort());
void main(stop.signal).then((exitCode) => process.exit(exitCode));
