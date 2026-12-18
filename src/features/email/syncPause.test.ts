import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SYNC_PAUSE_AFTER_HOURS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { exchangeAndBind } from "./oauth";
import { listSyncableAccountIds, pauseRefusedSync, readSyncPaused } from "./syncPause";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);
const HOUR_MS = 3_600_000;
const hoursAgo = (h: number): Date => new Date(Date.now() - h * HOUR_MS);

interface Seed {
  lastSyncAt?: Date | null;
  createdAt?: Date;
  status?: "connected" | "error" | "disconnected";
  lastErrorId?: string | null;
  email?: string;
}

async function seedAccount(db: TestDb, seed: Seed = {}): Promise<string> {
  const email = seed.email ?? `owner-${Math.random().toString(36).slice(2)}@example.com`;
  const u = await seedUser(db, { email });
  const row = (
    await db.execute(sql`
      INSERT INTO email_accounts (user_id, email_address, status, last_sync_at, last_error_id, created_at)
      VALUES (${u.id}, ${email}, ${seed.status ?? "error"}, ${seed.lastSyncAt === undefined ? hoursAgo(SYNC_PAUSE_AFTER_HOURS + 1) : seed.lastSyncAt},
        ${seed.lastErrorId === undefined ? "E_GMAIL_001" : seed.lastErrorId}, ${seed.createdAt ?? hoursAgo(24 * 90)})
      RETURNING id`)
  ).rows[0] as { id: string };
  return row.id;
}

async function accountRow(
  db: TestDb,
  id: string,
): Promise<{ status: string; last_error_id: string | null }> {
  return (await db.execute(sql`SELECT status, last_error_id FROM email_accounts WHERE id=${id}`))
    .rows[0] as { status: string; last_error_id: string | null };
}

const refused = (status: number, reason = "rateLimitExceeded"): AppError =>
  new AppError("E_GMAIL_001", "gmail call failed", { status, reason, retryAfterSeconds: null });

afterEach(() => vi.restoreAllMocks());

describe("pauseRefusedSync", () => {
  it("pauses a mailbox Google has refused with 429 for longer than the pause window", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await withTestDb(async (db) => {
      const id = await seedAccount(db);
      expect(await pauseRefusedSync(db, id, refused(429), SIG())).toBe(true);
      expect(await accountRow(db, id)).toEqual({
        status: "connected",
        last_error_id: ERROR_IDS.GMAIL_SYNC_PAUSED,
      });
    });
  });

  it("pauses on a 403 refusal too, leaving a still-connected mailbox connected", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await withTestDb(async (db) => {
      const id = await seedAccount(db, { status: "connected" });
      expect(await pauseRefusedSync(db, id, refused(403, "userRateLimitExceeded"), SIG())).toBe(
        true,
      );
      expect(await accountRow(db, id)).toEqual({
        status: "connected",
        last_error_id: ERROR_IDS.GMAIL_SYNC_PAUSED,
      });
    });
  });

  it("keeps backing off a refused mailbox that synced inside the pause window", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, { lastSyncAt: hoursAgo(SYNC_PAUSE_AFTER_HOURS - 1) });
      expect(await pauseRefusedSync(db, id, refused(429), SIG())).toBe(false);
      expect((await accountRow(db, id)).last_error_id).toBe("E_GMAIL_001");
    });
  });

  it("does not pause on a failure that is not a refusal, however long the mailbox has been failing", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db);
      expect(await pauseRefusedSync(db, id, refused(500, "backendError"), SIG())).toBe(false);
      const fromSync = new AppError("E_SYNC_001", "resync failed", { status: 429 });
      expect(await pauseRefusedSync(db, id, fromSync, SIG())).toBe(false);
      expect((await accountRow(db, id)).last_error_id).toBe("E_GMAIL_001");
    });
  });

  it("measures a never-synced mailbox from when it was connected", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await withTestDb(async (db) => {
      const fresh = await seedAccount(db, { lastSyncAt: null, createdAt: hoursAgo(1) });
      const old = await seedAccount(db, {
        lastSyncAt: null,
        createdAt: hoursAgo(SYNC_PAUSE_AFTER_HOURS + 1),
      });
      expect(await pauseRefusedSync(db, fresh, refused(429), SIG())).toBe(false);
      expect(await pauseRefusedSync(db, old, refused(429), SIG())).toBe(true);
    });
  });

  it("leaves a disconnected mailbox alone", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, { status: "disconnected", lastErrorId: "E_GMAIL_002" });
      expect(await pauseRefusedSync(db, id, refused(429), SIG())).toBe(false);
      expect(await accountRow(db, id)).toEqual({
        status: "disconnected",
        last_error_id: "E_GMAIL_002",
      });
    });
  });

  it("logs the pause once, with the reason and the hours since the last good sync", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await withTestDb(async (db) => {
      const id = await seedAccount(db, { lastSyncAt: hoursAgo(100) });
      await pauseRefusedSync(db, id, refused(429), SIG());
      expect(await pauseRefusedSync(db, id, refused(429), SIG())).toBe(true);
      const paused = warn.mock.calls.filter(([line]) => line === "[email.sync] paused");
      expect(paused).toHaveLength(1);
      expect(paused[0]?.[1]).toEqual({
        accountId: id,
        reason: "rateLimitExceeded",
        hoursSinceLastSync: 100,
      });
    });
  });
});

describe("the paused predicate", () => {
  it("drops a paused mailbox from the startup sync list, alongside disconnected ones", async () => {
    await withTestDb(async (db) => {
      const healthy = await seedAccount(db, { status: "connected", lastErrorId: null });
      const failing = await seedAccount(db);
      const paused = await seedAccount(db, { lastErrorId: ERROR_IDS.GMAIL_SYNC_PAUSED });
      const off = await seedAccount(db, { status: "disconnected" });
      const ids = await listSyncableAccountIds(db, SIG());
      expect(ids).toEqual(expect.arrayContaining([healthy, failing]));
      expect(ids).not.toContain(paused);
      expect(ids).not.toContain(off);
    });
  });

  it("reads a mailbox as paused only while it carries the paused error", async () => {
    await withTestDb(async (db) => {
      const paused = await seedAccount(db, { lastErrorId: ERROR_IDS.GMAIL_SYNC_PAUSED });
      const failing = await seedAccount(db);
      expect(await readSyncPaused(db, paused, SIG())).toBe(true);
      expect(await readSyncPaused(db, failing, SIG())).toBe(false);
    });
  });

  it("reconnecting a paused Gmail mailbox clears the pause, so it is synced again", async () => {
    await withTestDb(async (db) => {
      const id = await seedAccount(db, {
        email: "me@example.com",
        lastErrorId: ERROR_IDS.GMAIL_SYNC_PAUSED,
      });
      const owner = (await db.execute(sql`SELECT user_id FROM email_accounts WHERE id=${id}`))
        .rows[0] as { user_id: string };
      const r = await exchangeAndBind({
        signal: SIG(),
        db,
        code: "c",
        sessionUserId: owner.user_id,
        sessionEmail: "me@example.com",
        deps: {
          exchangeCode: () =>
            Promise.resolve({
              ok: true,
              value: { accessToken: "a", refreshToken: "r", scopes: [] },
            }),
          fetchIdentity: () =>
            Promise.resolve({
              ok: true,
              value: { email: "me@example.com", emailVerified: true, hd: "example.com" },
            }),
        },
      });
      expect(r).toEqual({ ok: true, value: { accountId: id } });
      expect(await accountRow(db, id)).toEqual({ status: "connected", last_error_id: null });
      expect(await readSyncPaused(db, id, SIG())).toBe(false);
      expect(await listSyncableAccountIds(db, SIG())).toContain(id);
    });
  });
});
