import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { ok } from "@/types/result";
import { applyParsedMessages } from "./applyMessages";
import type { ParsedMessage } from "./mimeParse";

const signal = new AbortController().signal;

function parsed(id: string, threadId: string): ParsedMessage {
  return {
    providerMessageId: id,
    threadId,
    fromEmail: "jane@acme.com",
    fromName: "Jane",
    toEmails: ["o@gunsnation.com"],
    ccEmails: [],
    subject: "Hello",
    snippet: "hi",
    bodyHtml: null,
    bodyText: "body",
    sentAt: new Date("2026-11-01T10:00:00Z"),
    participants: ["jane@acme.com", "o@gunsnation.com"],
    attachments: [],
  };
}

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function seedAccount(db: TestDb): Promise<string> {
  const u = (
    await db.execute(
      sql`INSERT INTO users (email, name) VALUES ('o@gunsnation.com','O') RETURNING id`,
    )
  ).rows[0] as { id: string };
  const acct = (
    await db.execute(
      sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${u.id},'o@gunsnation.com') RETURNING id`,
    )
  ).rows[0] as { id: string };
  return acct.id;
}

async function rejectBadMessageWith(db: TestDb, sqlState: string): Promise<void> {
  await db.execute(
    sql.raw(`
    CREATE FUNCTION reject_bad_email_message() RETURNS trigger AS $$
    BEGIN
      IF NEW.provider_message_id = 'bad@example.com' THEN
        RAISE EXCEPTION 'forced insert failure' USING ERRCODE = '${sqlState}';
      END IF;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `),
  );
  await db.execute(sql`
    CREATE TRIGGER reject_bad_email_message
    BEFORE INSERT ON email_messages
    FOR EACH ROW EXECUTE FUNCTION reject_bad_email_message()
  `);
}

describe("applyParsedMessages", () => {
  it("skips a message whose insert fails on bad data and applies the next one", async () => {
    await withTestDb(async (db) => {
      const acctId = await seedAccount(db);
      await rejectBadMessageWith(db, "22021");

      const result = await applyParsedMessages({ db, accountId: acctId, signal }, [
        parsed("bad@example.com", "pt1"),
        parsed("good@example.com", "pt1"),
      ]);

      expect(result).toEqual(ok(1));
      const rows = (
        await db.execute(
          sql`SELECT provider_message_id FROM email_messages WHERE account_id=${acctId}`,
        )
      ).rows;
      expect(rows).toEqual([{ provider_message_id: "good@example.com" }]);
    });
  });

  it("rethrows an insert failure that is not a data error so the sync retries", async () => {
    await withTestDb(async (db) => {
      const acctId = await seedAccount(db);
      await rejectBadMessageWith(db, "40P01");

      await expect(
        applyParsedMessages({ db, accountId: acctId, signal }, [
          parsed("bad@example.com", "pt1"),
          parsed("good@example.com", "pt1"),
        ]),
      ).rejects.toThrow();
    });
  });

  it("stores already-parsed messages without a provider fetch and skips a repeat", async () => {
    await withTestDb(async (db) => {
      const u = (
        await db.execute(
          sql`INSERT INTO users (email, name) VALUES ('o@gunsnation.com','O') RETURNING id`,
        )
      ).rows[0] as { id: string };
      const acct = (
        await db.execute(
          sql`INSERT INTO email_accounts (user_id, email_address) VALUES (${u.id},'o@gunsnation.com') RETURNING id`,
        )
      ).rows[0] as { id: string };
      const touched = new Set<string>();

      const first = await applyParsedMessages(
        { db, accountId: acct.id, signal, touchedThreadIds: touched },
        [parsed("p1", "pt1"), parsed("p2", "pt1")],
      );
      const repeat = await applyParsedMessages({ db, accountId: acct.id, signal }, [
        parsed("p1", "pt1"),
      ]);

      const rows = (
        await db.execute(sql`
          SELECT m.provider_message_id, m.direction, m.from_name, t.provider_thread_id
          FROM email_messages m JOIN email_threads t ON t.id = m.thread_id
          WHERE m.account_id=${acct.id} ORDER BY m.provider_message_id`)
      ).rows;
      expect(first).toEqual(ok(2));
      expect(repeat).toEqual(ok(0));
      expect([...touched]).toEqual(["pt1"]);
      expect(rows).toEqual([
        {
          provider_message_id: "p1",
          direction: "inbound",
          from_name: "Jane",
          provider_thread_id: "pt1",
        },
        {
          provider_message_id: "p2",
          direction: "inbound",
          from_name: "Jane",
          provider_thread_id: "pt1",
        },
      ]);
    });
  });
});
