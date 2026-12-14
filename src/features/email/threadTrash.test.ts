import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { AppError } from "@/constants/errorIds";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { err, ok } from "@/types/result";
import { stubMailProvider } from "./provider/stubProvider.test-helpers";
import { trashThread } from "./threadTrash";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);
const actorOf = (id: string): AuthUser => ({
  id,
  type: "regular",
  isActive: true,
  groupIds: new Set(),
});

async function seedThread(
  db: TestDb,
  ownerId: string,
  providerThreadId = "gmail-t1",
): Promise<string> {
  const acct = (
    await db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${ownerId}, 'o@gunsnation.com') RETURNING id`,
    )
  ).rows[0] as { id: string };
  const t = (
    await db.execute(
      sql`INSERT INTO email_threads (provider_thread_id, account_id, subject, last_message_at)
          VALUES (${providerThreadId}, ${acct.id}, 'S', now()) RETURNING id`,
    )
  ).rows[0] as { id: string };
  return t.id;
}

async function trashedAt(db: TestDb, threadId: string): Promise<string | null> {
  const r = (await db.execute(sql`SELECT trashed_at FROM email_threads WHERE id = ${threadId}`))
    .rows[0] as { trashed_at: string | null };
  return r.trashed_at;
}

describe("trashThread", () => {
  it("trashes via the provider op with the provider thread id and stamps trashed_at on success", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const threadId = await seedThread(db, owner.id, "gmail-abc");
      const trashCalls: unknown[] = [];
      const provider = stubMailProvider("gmail", {
        trashThread: (a) => {
          trashCalls.push(a);
          return Promise.resolve(ok(undefined));
        },
      });

      const res = await trashThread(db, { actor: actorOf(owner.id), threadId, provider }, SIG());
      expect(res.ok).toBe(true);
      expect(trashCalls).toEqual([expect.objectContaining({ providerThreadId: "gmail-abc" })]);
      expect(await trashedAt(db, threadId)).not.toBeNull();
    });
  });

  it("leaves trashed_at null when the provider trash fails", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const threadId = await seedThread(db, owner.id);
      const provider = stubMailProvider("gmail", {
        trashThread: () => Promise.resolve(err(new AppError("E_GMAIL_001", "provider down", {}))),
      });

      const res = await trashThread(db, { actor: actorOf(owner.id), threadId, provider }, SIG());
      expect(res.ok).toBe(false);
      expect(await trashedAt(db, threadId)).toBeNull();
    });
  });

  it("refuses a non-owner and never calls the provider", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "o@gunsnation.com" });
      const other = await seedUser(db, { email: "x@gunsnation.com" });
      const threadId = await seedThread(db, owner.id);
      const trashCalls: unknown[] = [];
      const provider = stubMailProvider("gmail", {
        trashThread: (a) => {
          trashCalls.push(a);
          return Promise.resolve(ok(undefined));
        },
      });

      const res = await trashThread(db, { actor: actorOf(other.id), threadId, provider }, SIG());
      expect(res.ok).toBe(false);
      expect(trashCalls).toHaveLength(0);
      expect(await trashedAt(db, threadId)).toBeNull();
    });
  });
});
