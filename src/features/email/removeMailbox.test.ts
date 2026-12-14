import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { removeMailbox } from "./removeMailbox";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
const SIG = (): AbortSignal => AbortSignal.timeout(8000);

async function count(db: TestDb, query: ReturnType<typeof sql>): Promise<number> {
  const row = (await db.execute(query)).rows[0] as { n: number };
  return row.n;
}

async function seedMailboxData(
  db: TestDb,
  args: { userId: string; email: string; prefix: string },
): Promise<{ accountId: string; threadId: string }> {
  const accountId = (
    await db.execute(sql`
      INSERT INTO email_accounts (user_id, email_address, status)
      VALUES (${args.userId}, ${args.email}, 'disconnected')
      RETURNING id
    `)
  ).rows[0] as { id: string };
  const acct = accountId.id;
  const threadId = (
    await db.execute(sql`
      INSERT INTO email_threads (provider_thread_id, account_id)
      VALUES (${`${args.prefix}-t1`}, ${acct})
      RETURNING id
    `)
  ).rows[0] as { id: string };
  const thr = threadId.id;
  const messageId = (
    await db.execute(sql`
      INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email)
      VALUES (${thr}, ${acct}, ${`${args.prefix}-m1`}, 'inbound', 'sender@example.com')
      RETURNING id
    `)
  ).rows[0] as { id: string };
  const msg = messageId.id;
  await db.execute(sql`
    INSERT INTO email_message_attachments (message_id, account_id, provider_attachment_id, filename, mime_type, size_bytes)
    VALUES (${msg}, ${acct}, ${`${args.prefix}-a1`}, 'invoice.pdf', 'application/pdf', 100)
  `);
  await db.execute(sql`
    INSERT INTO email_thread_reads (thread_id, user_id) VALUES (${thr}, ${args.userId})
  `);
  await db.execute(sql`
    INSERT INTO email_drafts (account_id, subject, body_html)
    VALUES (${acct}, ${`${args.prefix}-loose draft`}, '<p>hi</p>')
  `);
  await db.execute(sql`
    INSERT INTO email_drafts (account_id, thread_id, subject, body_html)
    VALUES (${acct}, ${thr}, ${`${args.prefix}-thread draft`}, '<p>hi</p>')
  `);
  const attemptId = (
    await db.execute(sql`
      INSERT INTO email_send_attempts (idempotency_key, message_id_header, account_id, thread_id, payload)
      VALUES (gen_random_uuid(), ${`${args.prefix}-header@example.com`}, ${acct}, ${thr}, '{}'::jsonb)
      RETURNING id
    `)
  ).rows[0] as { id: string };
  const att = attemptId.id;
  const tokenId = (
    await db.execute(sql`
      INSERT INTO email_tracking_tokens (token, send_attempt_id, message_id, recipient, kind)
      VALUES (${`${args.prefix}-tok`}, ${att}, ${msg}, 'sender@example.com', 'open')
      RETURNING id
    `)
  ).rows[0] as { id: string };
  await db.execute(sql`
    INSERT INTO email_tracking_events (token_id, message_id, event_type, recipient)
    VALUES (${tokenId.id}, ${msg}, 'open', 'sender@example.com')
  `);
  await db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid)
    VALUES (${acct}, 'INBOX', 'inbox', '1', '1')
  `);
  return { accountId: acct, threadId: thr };
}

describe("removeMailbox", () => {
  it("deletes the mailbox row and every dependent table, leaving other mailboxes intact", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { email: "remove@example.com" });
      const other = await seedUser(db, { email: "keep-owner@example.com" });
      const removed = await seedMailboxData(db, {
        userId: owner.id,
        email: "remove@example.com",
        prefix: "removed",
      });
      const kept = await seedMailboxData(db, {
        userId: other.id,
        email: "keep@example.com",
        prefix: "kept",
      });

      await removeMailbox(db, removed.accountId, SIG());

      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_accounts WHERE id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_threads WHERE account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_messages WHERE account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_message_attachments WHERE account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_drafts WHERE account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_send_attempts WHERE account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_tracking_tokens tk JOIN email_messages m ON m.id=tk.message_id WHERE m.account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_tracking_events e JOIN email_messages m ON m.id=e.message_id WHERE m.account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_account_folder_state WHERE account_id=${removed.accountId}`,
        ),
      ).toBe(0);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_thread_reads WHERE thread_id=${removed.threadId}`,
        ),
      ).toBe(0);

      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_accounts WHERE id=${kept.accountId}`,
        ),
      ).toBe(1);
      expect(
        await count(
          db,
          sql`SELECT count(*)::int AS n FROM email_threads WHERE id=${kept.threadId}`,
        ),
      ).toBe(1);
    });
  });
});
