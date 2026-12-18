import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SYNC_PAUSE_AFTER_HOURS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { ok } from "@/types/result";
import { exchangeAndBind } from "./oauth";
import { pauseRefusedSync } from "./syncPause";
import { exchangeTeamMailbox } from "./teamMailboxConnect";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);
const longAgo = (): Date => new Date(Date.now() - (SYNC_PAUSE_AFTER_HOURS + 28) * 3_600_000);
const refused = (): AppError =>
  new AppError("E_GMAIL_001", "gmail call failed", { status: 429, reason: "rateLimitExceeded" });
const deps = (email: string) => ({
  exchangeCode: () => Promise.resolve(ok({ accessToken: "a", refreshToken: "r", scopes: [] })),
  fetchIdentity: () => Promise.resolve(ok({ email, emailVerified: true, hd: "example.com" })),
});

async function lastErrorId(db: TestDb, id: string): Promise<string | null> {
  const res = await db.execute(sql`SELECT last_error_id FROM email_accounts WHERE id=${id}`);
  return (res.rows[0] as { last_error_id: string | null }).last_error_id;
}

afterEach(() => vi.restoreAllMocks());

describe("a reconnect restarts the pause window", () => {
  it("does not pause a personal mailbox again on the first refusal after its owner reconnects", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "rep@example.com" });
      const seeded = await db.execute(sql`
        INSERT INTO email_accounts (user_id, email_address, status, last_sync_at, last_error_id, created_at)
        VALUES (${owner.id}, 'rep@example.com', 'error', ${longAgo()}, ${ERROR_IDS.GMAIL_SYNC_PAUSED}, ${longAgo()})
        RETURNING id`);
      const id = (seeded.rows[0] as { id: string }).id;
      const bound = await exchangeAndBind({
        signal: SIG(),
        db,
        code: "c",
        sessionUserId: owner.id,
        sessionEmail: "rep@example.com",
        deps: deps("rep@example.com"),
      });
      expect(bound).toEqual({ ok: true, value: { accountId: id } });
      expect(await pauseRefusedSync(db, id, refused(), SIG())).toBe(false);
      expect(await lastErrorId(db, id)).toBeNull();
    });
  });

  it("does not pause a team mailbox again on the first refusal after an admin reconnects it", async () => {
    await withTestDb(async (db) => {
      const admin = await seedUser(db, { email: "admin@example.com", isAdmin: true });
      const seeded = await db.execute(sql`
        INSERT INTO email_accounts (kind, email_address, display_name, status, last_sync_at, last_error_id, created_at)
        VALUES ('team', 'sales@example.com', 'Sales', 'error', ${longAgo()}, ${ERROR_IDS.GMAIL_SYNC_PAUSED}, ${longAgo()})
        RETURNING id`);
      const id = (seeded.rows[0] as { id: string }).id;
      const bound = await exchangeTeamMailbox({
        db,
        actorId: admin.id,
        code: "c",
        backfillDays: 90,
        deps: deps("sales@example.com"),
        signal: SIG(),
      });
      expect(bound).toEqual({ ok: true, value: { accountId: id } });
      expect(await pauseRefusedSync(db, id, refused(), SIG())).toBe(false);
      expect(await lastErrorId(db, id)).toBeNull();
    });
  });
});
