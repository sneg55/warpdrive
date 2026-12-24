import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { lockMailLabelCatalog } from "./mailLabelsRepo";
import { setFollowUpStatus, setThreadLabel } from "./threadAttributes";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);
const actorOf = (id: string): AuthUser => ({
  id,
  type: "regular",
  isActive: true,
  groupIds: new Set(),
});

async function seedAccount(
  db: TestDb,
  ownerId: string,
  email = "o@gunsnation.com",
): Promise<string> {
  const acct = (
    await db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${ownerId}, ${email}) RETURNING id`,
    )
  ).rows[0] as { id: string };
  return acct.id;
}
async function seedThread(db: TestDb, acctId: string): Promise<string> {
  const t = (
    await db.execute(
      sql`INSERT INTO email_threads (provider_thread_id, account_id, subject, last_message_at) VALUES ('t1', ${acctId}, 'S', now()) RETURNING id`,
    )
  ).rows[0] as { id: string };
  return t.id;
}

async function seedOwnedThread(db: TestDb, labels: string[]) {
  const owner = await seedUser(db, { email: "o@example.com" });
  const threadId = await seedThread(db, await seedAccount(db, owner.id));
  for (const key of labels) {
    await db.execute(
      sql`UPDATE email_threads SET labels = array_append(labels, ${key}) WHERE id=${threadId}`,
    );
  }
  return { actor: actorOf(owner.id), threadId };
}

async function labelsOf(db: TestDb, threadId: string): Promise<string[]> {
  const { rows } = await db.execute(sql`SELECT labels FROM email_threads WHERE id=${threadId}`);
  return (rows[0] as { labels: string[] }).labels;
}

describe("setFollowUpStatus / setThreadLabel", () => {
  it("owner can set and read back the follow-up status", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const acctId = await seedAccount(db, owner.id);
      const threadId = await seedThread(db, acctId);
      const actor = actorOf(owner.id);

      const res = await setFollowUpStatus(db, { actor, threadId, status: "waiting" }, SIG());
      expect(res.ok).toBe(true);

      const row = (
        await db.execute(sql`SELECT follow_up_status FROM email_threads WHERE id=${threadId}`)
      ).rows[0] as { follow_up_status: string | null };
      expect(row.follow_up_status).toBe("waiting");
    });
  });

  it("adding a label keeps the ones already there, even if the caller never saw them", async () => {
    await withTestDb(async (db) => {
      const { actor, threadId } = await seedOwnedThread(db, ["later"]);
      const add = () =>
        setThreadLabel(db, { actor, threadId, key: "important", applied: true }, SIG());
      expect((await add()).ok).toBe(true);
      expect((await add()).ok).toBe(true);
      expect(await labelsOf(db, threadId)).toEqual(["later", "important"]);
    });
  });

  it("two people changing different labels at once both succeed", async () => {
    await withTestDb(async (db) => {
      const { actor, threadId } = await seedOwnedThread(db, ["later"]);
      await Promise.all([
        setThreadLabel(db, { actor, threadId, key: "important", applied: true }, SIG()),
        setThreadLabel(db, { actor, threadId, key: "later", applied: false }, SIG()),
        setThreadLabel(db, { actor, threadId, key: "to_do", applied: true }, SIG()),
      ]);
      expect((await labelsOf(db, threadId)).sort()).toEqual(["important", "to_do"]);
    });
  });

  it("removing a label takes only that one, also when the label no longer exists", async () => {
    await withTestDb(async (db) => {
      const { actor, threadId } = await seedOwnedThread(db, ["later", "gone", "important"]);
      const res = await setThreadLabel(db, { actor, threadId, key: "gone", applied: false }, SIG());
      expect(res.ok).toBe(true);
      expect(await labelsOf(db, threadId)).toEqual(["later", "important"]);
    });
  });

  it("refuses to add a label that does not exist", async () => {
    await withTestDb(async (db) => {
      const { actor, threadId } = await seedOwnedThread(db, []);
      const res = await setThreadLabel(
        db,
        { actor, threadId, key: "not_a_real_catalog_key", applied: true },
        SIG(),
      );
      expect(res.ok ? null : res.error.id).toBe("E_GMAIL_025");
      expect(await labelsOf(db, threadId)).toEqual([]);
    });
  });

  it("adding a label while it is being deleted waits, then refuses", async () => {
    await withTestDb(async (db) => {
      const { actor, threadId } = await seedOwnedThread(db, []);
      let adding: ReturnType<typeof setThreadLabel> | undefined;
      await db.transaction(async (deleting) => {
        await lockMailLabelCatalog(deleting, "exclusive", SIG());
        await deleting.execute(sql`DELETE FROM mail_labels WHERE key = 'important'`);
        adding = setThreadLabel(db, { actor, threadId, key: "important", applied: true }, SIG());
        await vi.waitFor(async () => {
          const { rows } = await db.execute(sql`
            SELECT count(*)::int AS blocked FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`);
          expect(rows[0]?.blocked).toBe(1);
        });
      });
      const res = await adding;
      expect(res?.ok).toBe(false);
      expect(await labelsOf(db, threadId)).toEqual([]);
    });
  });

  it("a stranger setting follow-up status on a non-owned thread gets E_GMAIL_011", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const other = await seedUser(db, { email: "x@gunsnation.com" });
      const acctId = await seedAccount(db, owner.id);
      const threadId = await seedThread(db, acctId);

      const res = await setFollowUpStatus(
        db,
        { actor: actorOf(other.id), threadId, status: "waiting" },
        SIG(),
      );
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.id).toBe("E_GMAIL_011");
    });
  });

  it("a stranger setting labels on a non-owned thread gets E_GMAIL_011", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const other = await seedUser(db, { email: "x@gunsnation.com" });
      const acctId = await seedAccount(db, owner.id);
      const threadId = await seedThread(db, acctId);

      const res = await setThreadLabel(
        db,
        { actor: actorOf(other.id), threadId, key: "important", applied: true },
        SIG(),
      );
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.id).toBe("E_GMAIL_011");
    });
  });
});
