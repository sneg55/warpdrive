import { Client } from "pg";
import { env } from "@/config/env";
import { db } from "@/db/client";
import { createRelay } from "@/server/ws/relay";
import { startWsServer } from "@/server/ws/server";

async function main(): Promise<void> {
  const listenClient = new Client({ connectionString: env.DATABASE_URL });
  await listenClient.connect();
  startWsServer(env.WS_LISTEN_PORT, { db, relay: createRelay(listenClient) });
  console.warn(`ws server listening on :${env.WS_LISTEN_PORT}`);
}

void main();
