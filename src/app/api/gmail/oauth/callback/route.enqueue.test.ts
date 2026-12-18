import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createTeamMailboxIntent } from "@/features/email/teamMailboxIntent";
import { ok } from "@/types/result";

const harness = vi.hoisted(() => ({
  db: null as Db | null,
  userId: "",
  sessionId: "",
  state: "",
  identityEmail: "",
  enqueueInitialSync: vi.fn<(accountId: string) => Promise<void>>(),
}));

vi.mock("next/headers", () => ({
  cookies: () =>
    Promise.resolve({ get: () => ({ value: harness.state }), delete: () => undefined }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () =>
    Promise.resolve({
      session: { userId: harness.userId, sessionId: harness.sessionId },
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
  new NextRequest(
    `https://crm.example.com/api/gmail/oauth/callback?code=c&state=${encodeURIComponent(harness.state)}`,
  );

async function seedSession(db: Db, email: string, isAdmin: boolean): Promise<void> {
  const user = await seedUser(db, { email, isAdmin });
  const res = await db.execute(sql`INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${`enqueue-${email}`}, ${user.id}, now() + interval '1 day') RETURNING id`);
  harness.db = db;
  harness.userId = user.id;
  harness.sessionId = (res.rows[0] as { id: string }).id;
}

async function storedToken(db: Db, address: string): Promise<{ id: string; token: unknown }> {
  const res = await db.execute(
    sql`SELECT id, refresh_token_enc AS token FROM email_accounts WHERE email_address=${address}`,
  );
  return res.rows[0] as { id: string; token: unknown };
}

afterEach(() => vi.clearAllMocks());

describe("GET /api/gmail/oauth/callback when the initial sync cannot be queued", () => {
  it("keeps the personal mailbox's tokens and tells the user its sync was not queued", async () => {
    await withTestDb(async (db) => {
      await seedSession(db, "rep@example.com", false);
      harness.state = "personal-state";
      harness.identityEmail = "rep@example.com";
      harness.enqueueInitialSync.mockRejectedValueOnce(
        new AppError(ERROR_IDS.JOBS_BOSS_MISSING, "no boss", {}),
      );
      const res = await GET(callback());
      expect(res.headers.get("location")).toMatch(/\/inbox\?connect=sync_not_queued$/);
      expect((await storedToken(db, "rep@example.com")).token).not.toBeNull();
    });
  });

  it("keeps the team mailbox's tokens and tells the admin its sync was not queued", async () => {
    await withTestDb(async (db) => {
      await seedSession(db, "admin@example.com", true);
      const intent = await createTeamMailboxIntent(
        db,
        { actorId: harness.userId, sessionId: harness.sessionId, backfillDays: 90 },
        AbortSignal.timeout(8000),
      );
      if (!intent.ok) throw intent.error;
      harness.state = intent.value;
      harness.identityEmail = "sales@example.com";
      harness.enqueueInitialSync.mockRejectedValueOnce(
        new AppError(ERROR_IDS.JOBS_BOSS_MISSING, "no boss", {}),
      );
      const res = await GET(callback());
      const stored = await storedToken(db, "sales@example.com");
      expect(stored.token).not.toBeNull();
      expect(res.headers.get("location")).toMatch(
        new RegExp(`/settings/team-mailboxes\\?mailbox=${stored.id}&connect=sync_not_queued$`),
      );
    });
  });
});
