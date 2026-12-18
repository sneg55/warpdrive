import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SYNC_PAUSE_AFTER_HOURS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { err, ok } from "@/types/result";
import { FakeGmailClient } from "./gmailFake";
import { stubMailProvider } from "./provider/stubProvider.test-helpers";
import { recoverFrom404 } from "./resync";
import { pauseRefusedSync } from "./syncPause";
import { enqueuePendingBackfill } from "./teamBackfillJobs";
import { seedTeamMailbox } from "./teamMailbox.test-helpers";
import { runTeamBackfillPage } from "./teamMailboxBackfill";
import { runSyncJob } from "./worker";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);
const PAUSED = ERROR_IDS.GMAIL_SYNC_PAUSED;

async function seedPausedPersonal(db: TestDb): Promise<string> {
  const u = await seedUser(db, { email: "rep@example.com" });
  const res = await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, last_history_id, status, last_sync_at, last_error_id)
    VALUES (${u.id}, 'rep@example.com', '100', 'connected', now() - interval '100 hours', ${PAUSED})
    RETURNING id`);
  return (res.rows[0] as { id: string }).id;
}

interface AccountRow {
  status: string;
  last_error_id: string | null;
  backfill_status: string | null;
}

async function accountRow(db: TestDb, id: string): Promise<AccountRow> {
  const res = await db.execute(
    sql`SELECT status, last_error_id, backfill_status FROM email_accounts WHERE id=${id}`,
  );
  return res.rows[0] as unknown as AccountRow;
}

async function seedPausedTeam(db: TestDb): Promise<string> {
  const member = await seedUser(db, { email: "member@example.com" });
  const { accountId } = await seedTeamMailbox(db, [member.id], SIG());
  await db.execute(sql`UPDATE email_accounts
    SET backfill_days=30, backfill_status='running', last_history_id='100', last_error_id=${PAUSED}
    WHERE id=${accountId}`);
  return accountId;
}

afterEach(() => vi.restoreAllMocks());

describe("an overlapping tick cannot clear the pause", () => {
  it("keeps the pause when a tick that started before it fails for another reason", async () => {
    await withTestDb(async (db) => {
      const id = await seedPausedPersonal(db);
      const failed = new AppError("E_GMAIL_001", "gmail call failed", { status: 500 });
      const r = await runSyncJob(
        db,
        { accountId: id, signal: SIG() },
        { resolveClient: () => Promise.resolve(err(failed)) },
      );
      expect(r.ok).toBe(false);
      expect((await accountRow(db, id)).last_error_id).toBe(PAUSED);
    });
  });

  it("keeps the pause when a full resync starts and then fails", async () => {
    await withTestDb(async (db) => {
      const id = await seedPausedPersonal(db);
      const gmail = new FakeGmailClient();
      gmail.listMessages = () =>
        Promise.resolve(err(new AppError("E_GMAIL_001", "gmail call failed", { status: 500 })));
      const r = await recoverFrom404(db, { accountId: id, gmail, signal: SIG() });
      expect(r.ok).toBe(false);
      expect(await accountRow(db, id)).toMatchObject({
        status: "connected",
        last_error_id: PAUSED,
      });
    });
  });
});

describe("a paused mailbox can still send", () => {
  it("keeps a connected mailbox's status when the pause lands, so it stays in the From picker", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await withTestDb(async (db) => {
      const u = await seedUser(db, { email: "sender@example.com" });
      const res = await db.execute(sql`
        INSERT INTO email_accounts (user_id, email_address, status, last_sync_at, last_error_id, created_at)
        VALUES (${u.id}, 'sender@example.com', 'connected',
          now() - make_interval(hours => ${SYNC_PAUSE_AFTER_HOURS + 1}), 'E_GMAIL_001', now() - interval '30 days')
        RETURNING id`);
      const id = (res.rows[0] as { id: string }).id;
      const refused = new AppError("E_GMAIL_001", "gmail call failed", { status: 429 });
      expect(await pauseRefusedSync(db, id, refused, SIG())).toBe(true);
      expect(await accountRow(db, id)).toMatchObject({
        status: "connected",
        last_error_id: PAUSED,
      });
    });
  });
});

describe("team history import waits out the pause", () => {
  it("queues no import page for a paused team mailbox", async () => {
    await withTestDb(async (db) => {
      const id = await seedPausedTeam(db);
      const enqueue = vi.fn(() => Promise.resolve());
      await enqueuePendingBackfill(db, id, enqueue, SIG());
      expect(enqueue).not.toHaveBeenCalled();
    });
  });

  it("reads nothing from the provider for a queued page and keeps the import's progress", async () => {
    await withTestDb(async (db) => {
      const id = await seedPausedTeam(db);
      const backfill = vi.fn(() => Promise.resolve(ok({ done: false })));
      const provider = stubMailProvider("gmail", { backfill });
      expect(await runTeamBackfillPage(db, { accountId: id, provider, signal: SIG() })).toEqual(
        ok({ done: true }),
      );
      expect(backfill).not.toHaveBeenCalled();
      expect((await accountRow(db, id)).backfill_status).toBe("running");
    });
  });
});
