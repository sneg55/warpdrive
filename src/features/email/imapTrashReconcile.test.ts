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

function headers(id: string, extra: string[] = []): string[] {
  return [
    `Message-ID: <${id}>`,
    "From: customer@example.com",
    "To: team@example.com",
    "Subject: hello",
    "Date: Mon, 07 Apr 2025 10:00:00 +0000",
    ...extra,
  ];
}

async function seedAccount(): Promise<string> {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const account = await ctx.db.execute(sql`
    INSERT INTO email_accounts (kind, email_address, connected_by_user_id, provider,
      provider_base_url, provider_credentials_enc, status)
    VALUES ('team', 'team@example.com', ${admin.id}, 'imap', 'imap.example.com',
      ${encryptImapCredentials(credentials)}, 'connected')
    RETURNING id
  `);
  const accountId = (account.rows[0] as { id: string }).id;
  await ctx.db.execute(
    sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${accountId}, ${admin.id})`,
  );
  await ctx.db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid)
    VALUES (${accountId}, 'INBOX', 'inbox', '7', '0'),
           (${accountId}, 'Trash', 'trash', '7', '0')
  `);
  return accountId;
}

function sync(accountId: string, boxes: ReturnType<typeof fakeBoxes>) {
  return syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(fakeSession(boxes)))) },
  );
}

async function threadRows(accountId: string) {
  return (
    await ctx.db.execute(sql`
      SELECT provider_thread_id, trashed_at FROM email_threads
      WHERE account_id=${accountId} ORDER BY provider_thread_id
    `)
  ).rows as { provider_thread_id: string; trashed_at: Date | null }[];
}

beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.db.execute(
    sql`TRUNCATE users, email_accounts, email_account_members, email_account_folder_state,
      email_threads, email_messages, email_message_attachments CASCADE`,
  );
});

it("marks a thread trashed when the server moved all of it to Trash", async () => {
  const accountId = await seedAccount();
  const boxes = fakeBoxes(["INBOX", "Trash"]);
  appendTo(boxes, "INBOX", headers("gone@example.com"), "arrived");
  await sync(accountId, boxes);
  expect((await threadRows(accountId))[0]?.trashed_at).toBeNull();
  boxes.get("INBOX")?.bodies.clear();
  appendTo(boxes, "Trash", headers("gone@example.com"), "arrived");
  await sync(accountId, boxes);
  const rows = await threadRows(accountId);
  expect(rows).toHaveLength(1);
  expect(rows[0]?.trashed_at).not.toBeNull();
});

it("leaves a thread alone when only some of it is in Trash", async () => {
  const accountId = await seedAccount();
  const boxes = fakeBoxes(["INBOX", "Trash"]);
  appendTo(boxes, "INBOX", headers("root@example.com"), "root");
  appendTo(
    boxes,
    "INBOX",
    headers("reply@example.com", ["References: <root@example.com>"]),
    "reply",
  );
  appendTo(
    boxes,
    "Trash",
    headers("reply@example.com", ["References: <root@example.com>"]),
    "reply",
  );
  await sync(accountId, boxes);
  expect((await threadRows(accountId))[0]?.trashed_at).toBeNull();
});

it("clears the flag when the message comes back out of Trash", async () => {
  const accountId = await seedAccount();
  const boxes = fakeBoxes(["INBOX", "Trash"]);
  appendTo(boxes, "INBOX", headers("back@example.com"), "arrived");
  await sync(accountId, boxes);
  boxes.get("INBOX")?.bodies.clear();
  appendTo(boxes, "Trash", headers("back@example.com"), "arrived");
  await sync(accountId, boxes);
  expect((await threadRows(accountId))[0]?.trashed_at).not.toBeNull();
  boxes.get("Trash")?.bodies.clear();
  appendTo(boxes, "INBOX", headers("back@example.com"), "restored");
  await sync(accountId, boxes);
  expect((await threadRows(accountId))[0]?.trashed_at).toBeNull();
});

it("keeps the flag when the trashed messages are permanently deleted", async () => {
  const accountId = await seedAccount();
  const boxes = fakeBoxes(["INBOX", "Trash"]);
  appendTo(boxes, "INBOX", headers("deleted@example.com"), "arrived");
  await sync(accountId, boxes);
  boxes.get("INBOX")?.bodies.clear();
  appendTo(boxes, "Trash", headers("deleted@example.com"), "arrived");
  await sync(accountId, boxes);
  expect((await threadRows(accountId))[0]?.trashed_at).not.toBeNull();

  boxes.get("Trash")?.bodies.clear();
  await sync(accountId, boxes);

  expect((await threadRows(accountId))[0]?.trashed_at).not.toBeNull();
});

it("does nothing when the mailbox has no Trash folder", async () => {
  const accountId = await seedAccount();
  await ctx.db.execute(sql`DELETE FROM email_account_folder_state WHERE role='trash'`);
  const boxes = fakeBoxes(["INBOX"]);
  appendTo(boxes, "INBOX", headers("kept@example.com"), "kept");
  await sync(accountId, boxes);
  expect((await threadRows(accountId))[0]?.trashed_at).toBeNull();
});
