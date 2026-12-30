import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client, Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { WebSocket } from "ws";
import * as schema from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { createRelay, type Relay } from "./relay";
import { startWsServer } from "./server";
import { mintTicket } from "./ticket";

let h: TestDb;
let relay: Relay;
let server: ReturnType<typeof startWsServer>;
let url: string;

beforeAll(async () => {
  h = await makeTestDb();
  const listenClient = new Client({ connectionString: h.url });
  await listenClient.connect();
  relay = createRelay(listenClient);
  const closedPool = new Pool({ connectionString: h.url });
  await closedPool.end();
  server = startWsServer(0, { db: drizzle(closedPool, { schema }), relay });
  await once(server, "listening");
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await relay.close();
  await h.close();
});

async function signInAndWaitForClose(): Promise<number> {
  const ws = new WebSocket(url);
  await once(ws, "open");
  const ticket = await mintTicket({ userId: randomUUID(), sessionId: randomUUID() });
  ws.send(JSON.stringify({ kind: "auth", ticket }));
  const [code] = (await once(ws, "close")) as [number];
  return code;
}

test("a database that refuses a query closes that connection for a retry, and the server lives on", async () => {
  expect(await signInAndWaitForClose()).toBe(1011);
  expect(await signInAndWaitForClose()).toBe(1011);
});
