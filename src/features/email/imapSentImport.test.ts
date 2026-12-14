import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { syncImapMailbox } from "./imapSync";
import { appendTo, fakeBoxes, fakeSession } from "./provider/imap-fake-session.test-helpers";
import { encryptImapCredentials, type ImapCredentials } from "./provider/imapCredentials";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: true,
  port: 993,
  secure: true,
};

async function seedAccount(): Promise<string> {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const account = await ctx.db.execute(sql`
    INSERT INTO email_accounts (kind, email_address, connected_by_user_id, provider,
      provider_base_url, provider_credentials_enc, provider_capabilities, status)
    VALUES ('team', 'team@example.com', ${admin.id}, 'imap', 'imap.example.com',
      ${encryptImapCredentials(credentials)},
      '{"canTrash":true,"maxRecipients":null,"savesSentCopy":true,"idempotentSend":false}'::jsonb, 'connected')
    RETURNING id
  `);
  const accountId = (account.rows[0] as { id: string }).id;
  await ctx.db.execute(
    sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${accountId}, ${admin.id})`,
  );
  await ctx.db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid)
    VALUES (${accountId}, 'INBOX', 'inbox', '7', '0'), (${accountId}, 'Sent', 'sent', '7', '0')
  `);
  return accountId;
}

beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.db.execute(
    sql`TRUNCATE users, email_accounts, email_account_members, email_account_folder_state, email_threads, email_messages, email_message_attachments CASCADE`,
  );
});

function sync(accountId: string, boxes: ReturnType<typeof fakeBoxes>) {
  return syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(fakeSession(boxes)))) },
  );
}

it("imports a phone-sent message from the Sent folder as outbound", async () => {
  const accountId = await seedAccount();
  const box = fakeBoxes(["INBOX", "Sent"]);
  appendTo(
    box,
    "Sent",
    [
      "Message-ID: <phone@example.com>",
      "From: team@example.com",
      "To: alice@example.com",
      "Subject: from the phone",
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
    ],
    "sent from the phone",
  );
  const result = await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(fakeSession(box)))) },
  );
  expect(result.ok ? result.value.applied : null).toBe(1);
  const rows = (
    await ctx.db.execute(
      sql`SELECT direction, provider_folder FROM email_messages WHERE account_id=${accountId}`,
    )
  ).rows;
  expect(rows).toEqual([{ direction: "outbound", provider_folder: "Sent" }]);
});

it("converges an appended Sent copy on the outbound row the send already stored", async () => {
  const accountId = await seedAccount();
  const box = fakeBoxes(["INBOX", "Sent"]);
  const thread = (
    await ctx.db.execute(
      sql`INSERT INTO email_threads (account_id, provider_thread_id, subject, last_message_at)
        VALUES (${accountId}, 'root@example.com', 'hi', now()) RETURNING id`,
    )
  ).rows[0] as { id: string };
  await ctx.db.execute(sql`
    INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email, sent_at)
    VALUES (${thread.id}, ${accountId}, 'appended@example.com', 'outbound', 'team@example.com', now())
  `);
  appendTo(
    box,
    "Sent",
    [
      "Message-ID: <appended@example.com>",
      "From: team@example.com",
      "To: alice@example.com",
      "Subject: hi",
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
      "References: <root@example.com>",
    ],
    "hi",
  );
  const result = await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(fakeSession(box)))) },
  );
  expect(result.ok ? result.value.applied : null).toBe(0);
  const rows = (
    await ctx.db.execute(sql`SELECT direction FROM email_messages WHERE account_id=${accountId}`)
  ).rows;
  expect(rows).toEqual([{ direction: "outbound" }]);
  const threads = (
    await ctx.db.execute(
      sql`SELECT provider_thread_id FROM email_threads WHERE account_id=${accountId}`,
    )
  ).rows;
  expect(threads).toEqual([{ provider_thread_id: "root@example.com" }]);
});

it("keeps an existing IMAP location when the later Sent copy has one too", async () => {
  const accountId = await seedAccount();
  const box = fakeBoxes(["INBOX", "Sent"]);
  const thread = (
    await ctx.db.execute(
      sql`INSERT INTO email_threads (account_id, provider_thread_id, subject, last_message_at)
        VALUES (${accountId}, 'root@example.com', 'hi', now()) RETURNING id`,
    )
  ).rows[0] as { id: string };
  await ctx.db.execute(sql`
    INSERT INTO email_messages
      (thread_id, account_id, provider_message_id, direction, from_email, sent_at,
       provider_folder, provider_uid)
    VALUES (${thread.id}, ${accountId}, 'located@example.com', 'outbound', 'team@example.com', now(),
      'INBOX', 7)
  `);
  appendTo(
    box,
    "Sent",
    [
      "Message-ID: <located@example.com>",
      "From: team@example.com",
      "To: alice@example.com",
      "Subject: hi",
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
      "References: <root@example.com>",
    ],
    "hi",
  );

  const result = await sync(accountId, box);
  expect(result.ok ? result.value.applied : null).toBe(0);

  const message = (
    await ctx.db.execute(sql`
      SELECT provider_folder, provider_uid::text, provider_references
      FROM email_messages
      WHERE account_id=${accountId} AND provider_message_id='located@example.com'
    `)
  ).rows[0];
  expect(message).toEqual({
    provider_folder: "INBOX",
    provider_uid: "7",
    provider_references: "<root@example.com>",
  });
});

it("fills the IMAP location, threading headers and attachments on the later Sent import", async () => {
  const accountId = await seedAccount();
  const box = fakeBoxes(["INBOX", "Sent"]);
  const thread = (
    await ctx.db.execute(
      sql`INSERT INTO email_threads (account_id, provider_thread_id, subject, last_message_at)
        VALUES (${accountId}, 'root@example.com', 'hi', now()) RETURNING id`,
    )
  ).rows[0] as { id: string };
  await ctx.db.execute(sql`
    INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email, sent_at)
    VALUES (${thread.id}, ${accountId}, 'sent-later@example.com', 'outbound', 'team@example.com', now())
  `);
  appendTo(
    box,
    "Sent",
    [
      "Message-ID: <sent-later@example.com>",
      "From: team@example.com",
      "To: alice@example.com",
      "Subject: hi",
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
      "MIME-Version: 1.0",
      'Content-Type: multipart/mixed; boundary="BOUND"',
      "References: <root@example.com>",
    ],
    [
      "--BOUND",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "see attached",
      "--BOUND",
      'Content-Type: application/pdf; name="report.pdf"',
      'Content-Disposition: attachment; filename="report.pdf"',
      "Content-Transfer-Encoding: base64",
      "",
      "aGVsbG8gd29ybGQh",
      "--BOUND--",
    ].join("\r\n"),
  );

  const first = await sync(accountId, box);
  expect(first.ok ? first.value.applied : null).toBe(0);

  const message = (
    await ctx.db.execute(sql`
      SELECT provider_folder, provider_uid::text, provider_references, provider_in_reply_to
      FROM email_messages
      WHERE account_id=${accountId} AND provider_message_id='sent-later@example.com'
    `)
  ).rows[0];
  expect(message).toEqual({
    provider_folder: "Sent",
    provider_uid: "1",
    provider_references: "<root@example.com>",
    provider_in_reply_to: null,
  });

  const attachments = (
    await ctx.db.execute(sql`
      SELECT provider_attachment_id, filename, mime_type
      FROM email_message_attachments
      WHERE account_id=${accountId}
      ORDER BY provider_attachment_id
    `)
  ).rows;
  expect(attachments).toEqual([
    {
      provider_attachment_id: "1",
      filename: "report.pdf",
      mime_type: "application/pdf",
    },
  ]);

  await ctx.db.execute(sql`
    UPDATE email_account_folder_state SET last_uid='0'
    WHERE account_id=${accountId} AND folder='Sent'
  `);
  await sync(accountId, box);
  const afterReplay = (
    await ctx.db.execute(sql`
      SELECT count(*)::int AS count FROM email_message_attachments WHERE account_id=${accountId}
    `)
  ).rows[0];
  expect(afterReplay).toEqual({ count: 1 });
});
