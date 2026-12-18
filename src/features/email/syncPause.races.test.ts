import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { FakeGmailClient } from "./gmailFake";
import { gmailProvider } from "./provider/gmailProvider";
import { recoverFrom404 } from "./resync";
import { syncMailbox } from "./sync";
import { pauseRefusedSync, readSyncPaused } from "./syncPause";
import { runTeamBackfillJob } from "./teamBackfillJobs";
import { seedTeamMailbox } from "./teamMailbox.test-helpers";
import { finishSyncTick } from "./workerJobs";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);
const PAUSED = ERROR_IDS.GMAIL_SYNC_PAUSED;

async function seedPersonal(db: TestDb, status: string, lastErrorId: string): Promise<string> {
  const u = await seedUser(db, { email: "rep@example.com" });
  const res = await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, last_history_id, status, last_sync_at, last_error_id, created_at)
    VALUES (${u.id}, 'rep@example.com', '100', ${status}, now() - interval '100 hours', ${lastErrorId}, now() - interval '30 days')
    RETURNING id`);
  return (res.rows[0] as { id: string }).id;
}

async function row(
  db: TestDb,
  id: string,
): Promise<{ status: string; last_error_id: string | null; backfill_status: string | null }> {
  const res = await db.execute(
    sql`SELECT status, last_error_id, backfill_status FROM email_accounts WHERE id=${id}`,
  );
  return res.rows[0] as unknown as {
    status: string;
    last_error_id: string | null;
    backfill_status: string | null;
  };
}

afterEach(() => vi.restoreAllMocks());

describe("a tick that started before the pause and then succeeds", () => {
  it("keeps the pause after an incremental sync succeeds and queues no next tick", async () => {
    await withTestDb(async (db) => {
      const id = await seedPersonal(db, "connected", PAUSED);
      const gmail = new FakeGmailClient();
      const result = await syncMailbox(db, {
        accountId: id,
        gmail,
        provider: gmailProvider(gmail),
        signal: SIG(),
      });
      expect(result.ok).toBe(true);
      expect((await row(db, id)).last_error_id).toBe(PAUSED);
      const send = vi.fn(() => Promise.resolve("job-1"));
      await finishSyncTick({ send }, id, result, {
        pendingTicks: () => Promise.resolve(0),
        isPaused: (accountId) => readSyncPaused(db, accountId, SIG()),
        pauseRefused: () => Promise.resolve(false),
      });
      expect(send).not.toHaveBeenCalled();
    });
  });

  it("keeps the pause after a full resync succeeds", async () => {
    await withTestDb(async (db) => {
      const id = await seedPersonal(db, "connected", PAUSED);
      const r = await recoverFrom404(db, {
        accountId: id,
        gmail: new FakeGmailClient(),
        signal: SIG(),
      });
      expect(r.ok).toBe(true);
      expect((await row(db, id)).last_error_id).toBe(PAUSED);
    });
  });
});

describe("a refusal during a full resync", () => {
  it("pauses with the mailbox connected, so it stays in the From picker", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await withTestDb(async (db) => {
      const id = await seedPersonal(db, "error", ERROR_IDS.SYNC_CURSOR_EXPIRED);
      const refused = new AppError("E_GMAIL_001", "gmail call failed", { status: 429 });
      expect(await pauseRefusedSync(db, id, refused, SIG())).toBe(true);
      expect(await row(db, id)).toMatchObject({ status: "connected", last_error_id: PAUSED });
    });
  });
});

describe("a queued team history import job", () => {
  it("does nothing for a paused mailbox: no token refresh, no failure, progress kept", async () => {
    await withTestDb(async (db) => {
      const member = await seedUser(db, { email: "member@example.com" });
      const { accountId } = await seedTeamMailbox(db, [member.id], SIG());
      await db.execute(sql`UPDATE email_accounts
        SET backfill_days=30, backfill_status='running', last_history_id='100', last_error_id=${PAUSED}
        WHERE id=${accountId}`);
      await expect(runTeamBackfillJob(db, accountId, SIG())).resolves.toBeUndefined();
      expect(await row(db, accountId)).toMatchObject({ backfill_status: "running" });
    });
  });
});
