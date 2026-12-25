import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CALENDAR_CONNECT_STATE_PREFIX, CALENDAR_SCOPES } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { GMAIL_SCOPES } from "@/features/email/oauth";
import { readCalendarConnection } from "@/features/scheduling/google/connect";
import { ok } from "@/types/result";

const harness = vi.hoisted(() => ({
  db: null as Db | null,
  userId: "",
  cookie: "",
  scopes: [] as string[],
  enqueueInitialSync: vi.fn<(accountId: string) => Promise<void>>(() => Promise.resolve()),
}));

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
      Promise.resolve(ok({ accessToken: "access", refreshToken: "new", scopes: harness.scopes })),
    fetchIdentity: () =>
      Promise.resolve(ok({ email: "rep@example.com", emailVerified: true, hd: "example.com" })),
  },
}));
vi.mock("@/features/email/syncScheduling", () => ({
  enqueueInitialSync: harness.enqueueInitialSync,
}));

import { NextRequest } from "next/server";
import { GET } from "./route";

const STATE = `${CALENDAR_CONNECT_STATE_PREFIX}abc`;
const SCHEDULER = "https://crm.example.com/activities/scheduler";

function callback(query: string, cookie: string = STATE): Promise<Response> {
  harness.cookie = cookie;
  return GET(new NextRequest(`https://crm.example.com/api/gmail/oauth/callback?${query}`));
}

const location = (res: Response): string => {
  const url = new URL(res.headers.get("location") ?? "");
  return `${url.pathname}${url.search}`;
};

const path = (status: string): string => `${new URL(SCHEDULER).pathname}?connect=${status}`;

async function seedMailbox(db: Db): Promise<string> {
  const user = await seedUser(db, { email: "rep@example.com" });
  harness.db = db;
  harness.userId = user.id;
  await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, refresh_token_enc, scopes, status)
    VALUES (${user.id}, 'rep@example.com', '\\x01'::bytea, ${JSON.stringify(GMAIL_SCOPES)}::jsonb, 'connected')`);
  return user.id;
}

async function storedMailbox(db: Db): Promise<unknown> {
  const res = await db.execute(
    sql`SELECT encode(refresh_token_enc, 'hex') AS token, scopes FROM email_accounts`,
  );
  return res.rows[0];
}

afterEach(() => vi.clearAllMocks());

describe("GET /api/gmail/oauth/callback for a calendar connect", () => {
  it("saves the grant, queues the mail sync and returns to the scheduler", async () => {
    await withTestDb(async (db) => {
      const userId = await seedMailbox(db);
      harness.scopes = [...GMAIL_SCOPES, ...CALENDAR_SCOPES];

      const out = await callback(`code=c&state=${STATE}`);

      expect(location(out)).toBe(path("ok"));
      const connection = await readCalendarConnection(db, userId, new AbortController().signal);
      expect(connection.state).toBe("ready");
      expect(harness.enqueueInitialSync).toHaveBeenCalledTimes(1);
    });
  });

  for (const missing of GMAIL_SCOPES) {
    it(`keeps the old token when ${missing} was unticked`, async () => {
      await withTestDb(async (db) => {
        await seedMailbox(db);
        const before = await storedMailbox(db);
        harness.scopes = [...GMAIL_SCOPES.filter((s) => s !== missing), ...CALENDAR_SCOPES];

        const out = await callback(`code=c&state=${STATE}`);

        expect(location(out)).toBe(path("error"));
        expect(await storedMailbox(db)).toEqual(before);
        expect(harness.enqueueInitialSync).not.toHaveBeenCalled();
      });
    });
  }

  it("applies the Gmail scope check to the state it validated when the query repeats it", async () => {
    await withTestDb(async (db) => {
      await seedMailbox(db);
      const before = await storedMailbox(db);
      harness.scopes = [...CALENDAR_SCOPES];

      const out = await callback(`code=c&state=plain&state=${STATE}`);

      expect(location(out)).toBe(path("error"));
      expect(await storedMailbox(db)).toEqual(before);
    });
  });

  it("saves the Gmail grant but stays without permission when a calendar scope was unticked", async () => {
    await withTestDb(async (db) => {
      const userId = await seedMailbox(db);
      harness.scopes = [...GMAIL_SCOPES, CALENDAR_SCOPES[0]];

      const out = await callback(`code=c&state=${STATE}`);

      expect(location(out)).toBe(path("ok"));
      expect(await storedMailbox(db)).toMatchObject({ scopes: harness.scopes });
      expect(await readCalendarConnection(db, userId, new AbortController().signal)).toEqual({
        state: "needs_permission",
      });
    });
  });

  it("returns to the scheduler when the user cancels on Google's consent screen", async () => {
    const out = await callback(`error=access_denied&state=${STATE}`);
    expect(location(out)).toBe(path("error"));
  });

  it("returns to the scheduler when the state does not match the cookie", async () => {
    const out = await callback(`code=c&state=${STATE}`, `${CALENDAR_CONNECT_STATE_PREFIX}xyz`);
    expect(location(out)).toBe(path("error"));
  });

  it("returns to the scheduler when the connect throws", async () => {
    harness.userId = "not-a-uuid";
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await withTestDb(async (db) => {
      harness.db = db;
      const out = await callback(`code=c&state=${STATE}`);
      expect(location(out)).toBe(path("error"));
    });
    log.mockRestore();
  });

  it("says so on the scheduler when the mail sync could not be queued", async () => {
    await withTestDb(async (db) => {
      await seedMailbox(db);
      harness.scopes = [...GMAIL_SCOPES, ...CALENDAR_SCOPES];
      harness.enqueueInitialSync.mockRejectedValueOnce(new Error("queue down"));
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

      const out = await callback(`code=c&state=${STATE}`);

      expect(location(out)).toBe(path("sync_not_queued"));
      log.mockRestore();
    });
  });
});
