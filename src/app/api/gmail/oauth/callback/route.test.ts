import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { ok } from "@/types/result";

const harness = vi.hoisted(() => ({
  db: null as Db | null,
  userId: "",
  identityEmail: "",
  enqueueInitialSync: vi.fn<(accountId: string) => Promise<void>>(() => Promise.resolve()),
}));

vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: "state-1" }), delete: () => undefined }),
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
      Promise.resolve(ok({ accessToken: "access", refreshToken: "refresh", scopes: [] })),
    fetchIdentity: () =>
      Promise.resolve(ok({ email: harness.identityEmail, emailVerified: true, hd: "example.com" })),
  },
}));
vi.mock("@/features/email/syncScheduling", () => ({
  enqueueInitialSync: harness.enqueueInitialSync,
}));

import { NextRequest } from "next/server";
import { GET } from "./route";

const callback = (): NextRequest =>
  new NextRequest("https://crm.example.com/api/gmail/oauth/callback?code=c&state=state-1");

async function seedPausedMailbox(db: Db): Promise<string> {
  const owner = await seedUser(db, { email: "rep@example.com" });
  harness.db = db;
  harness.userId = owner.id;
  const res = await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, status, last_error_id)
    VALUES (${owner.id}, 'rep@example.com', 'connected', ${ERROR_IDS.GMAIL_SYNC_PAUSED})
    RETURNING id`);
  return (res.rows[0] as { id: string }).id;
}

async function lastErrorId(db: Db, id: string): Promise<string | null> {
  const res = await db.execute(sql`SELECT last_error_id FROM email_accounts WHERE id=${id}`);
  return (res.rows[0] as { last_error_id: string | null }).last_error_id;
}

afterEach(() => vi.clearAllMocks());

describe("GET /api/gmail/oauth/callback", () => {
  it("clears a paused mailbox's pause and queues its sync when its owner reconnects", async () => {
    await withTestDb(async (db) => {
      const id = await seedPausedMailbox(db);
      harness.identityEmail = "rep@example.com";
      const res = await GET(callback());
      expect(res.headers.get("location")).toMatch(/\/inbox\?connect=ok$/);
      expect(await lastErrorId(db, id)).toBeNull();
      expect(harness.enqueueInitialSync).toHaveBeenCalledWith(id);
    });
  });

  it("keeps the pause and queues nothing when Google signs in a different address", async () => {
    await withTestDb(async (db) => {
      const id = await seedPausedMailbox(db);
      harness.identityEmail = "someone-else@example.com";
      const res = await GET(callback());
      expect(res.headers.get("location")).toMatch(/\/inbox\?connect=error$/);
      expect(await lastErrorId(db, id)).toBe(ERROR_IDS.GMAIL_SYNC_PAUSED);
      expect(harness.enqueueInitialSync).not.toHaveBeenCalled();
    });
  });
});
