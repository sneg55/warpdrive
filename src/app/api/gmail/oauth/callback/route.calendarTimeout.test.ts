import { sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_CONNECT_STATE_PREFIX, CALENDAR_SCOPES } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { GMAIL_SCOPES } from "@/features/email/oauth";
import { ok } from "@/types/result";

const harness = vi.hoisted(() => ({
  db: null as Db | null,
  userId: "",
  cookie: "",
  scopes: [] as string[],
  exchangeTimesOut: false,
  deadline: new AbortController(),
  enqueueInitialSync: vi.fn<(accountId: string) => Promise<void>>(),
}));

function timeOut(): Promise<never> {
  harness.deadline.abort(new DOMException("timed out", "TimeoutError"));
  return Promise.reject(harness.deadline.signal.reason as Error);
}

vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({ get: () => ({ value: harness.cookie }), delete: () => undefined }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () =>
    Promise.resolve({
      session: { userId: harness.userId, sessionId: "00000000-0000-4000-8000-000000000001" },
      db: harness.db,
    }),
}));
vi.mock("@/features/email/gmailOAuthHttp", () => ({
  gmailOAuthDeps: {
    exchangeCode: () =>
      harness.exchangeTimesOut
        ? timeOut()
        : Promise.resolve(
            ok({ accessToken: "access", refreshToken: "new", scopes: harness.scopes }),
          ),
    fetchIdentity: () =>
      Promise.resolve(ok({ email: "rep@example.com", emailVerified: true, hd: "example.com" })),
  },
}));
vi.mock("@/features/email/syncScheduling", () => ({
  enqueueInitialSync: harness.enqueueInitialSync,
}));

import { NextRequest } from "next/server";
import { GET } from "./route";

const CALENDAR_STATE = `${CALENDAR_CONNECT_STATE_PREFIX}abc`;
const NORMAL_STATE = "plain-state";

function callback(state: string): Promise<Response> {
  harness.cookie = state;
  return GET(
    new NextRequest(`https://crm.example.com/api/gmail/oauth/callback?code=c&state=${state}`),
  );
}

async function seedOwner(db: Db): Promise<void> {
  const user = await seedUser(db, { email: "rep@example.com" });
  harness.db = db;
  harness.userId = user.id;
}

async function storedScopes(db: Db): Promise<unknown[]> {
  const res = await db.execute(sql`SELECT scopes FROM email_accounts`);
  return res.rows.map((row) => row.scopes);
}

beforeEach(() => {
  harness.deadline = new AbortController();
  harness.exchangeTimesOut = false;
  harness.scopes = [...GMAIL_SCOPES, ...CALENDAR_SCOPES];
  harness.enqueueInitialSync.mockReset();
  vi.spyOn(AbortSignal, "timeout").mockImplementation(() => harness.deadline.signal);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => vi.restoreAllMocks());

describe("GET /api/gmail/oauth/callback running out of time", () => {
  it("returns a calendar trip to the scheduler with an error before anything is saved", async () => {
    await withTestDb(async (db) => {
      await seedOwner(db);
      harness.exchangeTimesOut = true;

      const out = await callback(CALENDAR_STATE);

      expect(out.headers.get("location")).toMatch(/\/activities\/scheduler\?connect=error$/);
      expect(await storedScopes(db)).toEqual([]);
    });
  });

  it("returns a calendar trip to the scheduler as not synced once the grant is saved", async () => {
    await withTestDb(async (db) => {
      await seedOwner(db);
      harness.enqueueInitialSync.mockImplementationOnce(timeOut);

      const out = await callback(CALENDAR_STATE);

      expect(out.headers.get("location")).toMatch(
        /\/activities\/scheduler\?connect=sync_not_queued$/,
      );
      expect(await storedScopes(db)).toEqual([harness.scopes]);
    });
  });

  it("still rejects a normal connect that times out before saving", async () => {
    await withTestDb(async (db) => {
      await seedOwner(db);
      harness.exchangeTimesOut = true;

      await expect(callback(NORMAL_STATE)).rejects.toThrow("timed out");
    });
  });

  it("still rejects a normal connect that times out while queuing the sync", async () => {
    await withTestDb(async (db) => {
      await seedOwner(db);
      harness.enqueueInitialSync.mockImplementationOnce(timeOut);

      await expect(callback(NORMAL_STATE)).rejects.toThrow("timed out");
    });
  });
});
