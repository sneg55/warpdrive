import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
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

async function storedToken(
  db: Db,
  address: string,
): Promise<{ id: string; token: unknown } | undefined> {
  const res = await db.execute(
    sql`SELECT id, refresh_token_enc AS token FROM email_accounts WHERE email_address=${address}`,
  );
  return res.rows[0] as { id: string; token: unknown } | undefined;
}

afterEach(() => vi.clearAllMocks());

describe("GET /api/gmail/oauth/callback for a team mailbox Reconnect", () => {
  it("rejects a different Google account and sends the admin back to that mailbox with the reason", async () => {
    await withTestDb(async (db) => {
      await seedSession(db, "admin@example.com", true);
      const res = await db.execute(sql`
        INSERT INTO email_accounts (kind, email_address, display_name, status)
        VALUES ('team', 'sales@example.com', 'Sales', 'disconnected') RETURNING id`);
      const target = (res.rows[0] as { id: string }).id;
      const intent = await createTeamMailboxIntent(
        db,
        {
          actorId: harness.userId,
          sessionId: harness.sessionId,
          backfillDays: 90,
          reconnectAccountId: target,
        },
        AbortSignal.timeout(8000),
      );
      if (!intent.ok) throw intent.error;
      harness.state = intent.value;
      harness.identityEmail = "other@example.com";
      const out = await GET(callback());
      expect(out.headers.get("location")).toMatch(
        new RegExp(`/settings/team-mailboxes\\?mailbox=${target}&connect=account_mismatch$`),
      );
      expect(await storedToken(db, "other@example.com")).toBeUndefined();
      expect((await storedToken(db, "sales@example.com"))?.token).toBeNull();
      expect(harness.enqueueInitialSync).not.toHaveBeenCalled();
    });
  });

  it("reconnects the same mailbox and queues its sync when Google signs in as its address", async () => {
    await withTestDb(async (db) => {
      await seedSession(db, "admin@example.com", true);
      const res = await db.execute(sql`
        INSERT INTO email_accounts (kind, email_address, display_name, status)
        VALUES ('team', 'sales@example.com', 'Sales', 'disconnected') RETURNING id`);
      const target = (res.rows[0] as { id: string }).id;
      const intent = await createTeamMailboxIntent(
        db,
        {
          actorId: harness.userId,
          sessionId: harness.sessionId,
          backfillDays: 90,
          reconnectAccountId: target,
        },
        AbortSignal.timeout(8000),
      );
      if (!intent.ok) throw intent.error;
      harness.state = intent.value;
      harness.identityEmail = "sales@example.com";
      harness.enqueueInitialSync.mockResolvedValueOnce(undefined);
      const out = await GET(callback());
      expect(out.headers.get("location")).toMatch(
        new RegExp(`/settings/team-mailboxes\\?mailbox=${target}$`),
      );
      expect((await storedToken(db, "sales@example.com"))?.token).not.toBeNull();
      expect(harness.enqueueInitialSync).toHaveBeenCalledWith(target);
    });
  });
});
