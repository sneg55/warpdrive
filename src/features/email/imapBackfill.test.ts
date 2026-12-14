import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { backfillImapMailbox } from "./imapBackfill";
import {
  appendTo,
  type FakeBox,
  fakeBoxes,
  fakeSession,
} from "./provider/imap-fake-session.test-helpers";
import type { ImapCredentials } from "./provider/imapCredentials";
import type { ImapFolders } from "./provider/imapProvider";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: true,
  port: 993,
  secure: true,
};

const folders: ImapFolders = { inbox: "INBOX", sent: null, trash: null };

function headers(id: string, date: string, from = "customer@example.com"): string[] {
  return [
    `Message-ID: <${id}>`,
    `From: ${from}`,
    "To: team@example.com",
    `Subject: ${id}`,
    `Date: ${date}`,
  ];
}

async function seedAccount(over: { backfillDays?: number | null; archived?: boolean } = {}) {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const backfillDays = over.backfillDays === undefined ? 90 : over.backfillDays;
  const account = await ctx.db.execute(sql`
    INSERT INTO email_accounts (kind, email_address, connected_by_user_id, provider,
      provider_base_url, provider_credentials_enc, backfill_days, status,
      provider_capabilities, backfill_started_at)
    VALUES ('team', 'team@example.com', ${admin.id}, 'imap', 'imap.example.com',
      '\\x00'::bytea, ${backfillDays}, 'connected',
      '{"canTrash":false,"maxRecipients":null,"savesSentCopy":false,"idempotentSend":false}'::jsonb,
      now())
    RETURNING id
  `);
  const accountId = (account.rows[0] as { id: string }).id;
  await ctx.db.execute(
    sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${accountId}, ${admin.id})`,
  );
  await ctx.db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid)
    VALUES (${accountId}, 'INBOX', 'inbox', '7', '0')
  `);
  return { accountId, adminId: admin.id };
}

function run(accountId: string, boxes: Map<string, FakeBox>, over: { sinceDays?: number } = {}) {
  return backfillImapMailbox(
    ctx.db,
    {
      accountId,
      credentials,
      host: "imap.example.com",
      folders,
      sinceDays: over.sinceDays ?? 90,
      signal: AbortSignal.timeout(8000),
    },
    { openSession: vi.fn(() => Promise.resolve(ok(fakeSession(boxes)))) },
  );
}

async function accountRow(accountId: string) {
  return (
    await ctx.db.execute(sql`
      SELECT backfill_page_token, backfill_status, backfill_started_at, backfill_error_id
      FROM email_accounts WHERE id=${accountId}
    `)
  ).rows[0] as {
    backfill_page_token: string | null;
    backfill_status: string | null;
    backfill_started_at: Date | null;
    backfill_error_id: string | null;
  };
}

async function messageRows(accountId: string) {
  return (
    await ctx.db.execute(sql`
      SELECT provider_message_id, direction FROM email_messages
      WHERE account_id=${accountId} ORDER BY provider_message_id
    `)
  ).rows as { provider_message_id: string; direction: string }[];
}

const daysAgo = (n: number): string => new Date(Date.now() - n * 86_400_000).toUTCString();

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

it("imports the window and reports done when the range is exhausted", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  appendTo(boxes, "INBOX", headers("old@example.com", daysAgo(10)), "ten days ago");
  appendTo(boxes, "INBOX", headers("new@example.com", daysAgo(2)), "two days ago");
  const result = await run(accountId, boxes);
  expect(result.ok ? result.value.done : null).toBe(true);
  expect(await messageRows(accountId)).toEqual([
    { provider_message_id: "new@example.com", direction: "inbound" },
    { provider_message_id: "old@example.com", direction: "inbound" },
  ]);
  expect(await accountRow(accountId)).toMatchObject({
    backfill_page_token: null,
    backfill_status: "done",
  });
});

it("skips mail older than the backfill window", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  appendTo(boxes, "INBOX", headers("inside@example.com", daysAgo(5)), "inside");
  appendTo(boxes, "INBOX", headers("outside@example.com", daysAgo(400)), "outside");
  const result = await run(accountId, boxes);
  expect(result.ok ? result.value.done : null).toBe(true);
  expect((await messageRows(accountId)).map((r) => r.provider_message_id)).toEqual([
    "inside@example.com",
  ]);
});

it("pages newest first in batches of fifty and reports not done", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  for (let i = 1; i <= 60; i++) {
    appendTo(boxes, "INBOX", headers(`m${i}@example.com`, daysAgo(1)), `body ${i}`);
  }
  const first = await run(accountId, boxes);
  expect(first.ok ? first.value.done : null).toBe(false);
  const rows = await messageRows(accountId);
  expect(rows).toHaveLength(50);
  expect(rows.map((r) => r.provider_message_id)).toContain("m60@example.com");
  expect(rows.map((r) => r.provider_message_id)).not.toContain("m1@example.com");
  expect((await accountRow(accountId)).backfill_page_token).toBe("10");
});

it("resumes from the persisted token on the next page", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  for (let i = 1; i <= 60; i++) {
    appendTo(boxes, "INBOX", headers(`m${i}@example.com`, daysAgo(1)), `body ${i}`);
  }
  await run(accountId, boxes);
  const second = await run(accountId, boxes);
  expect(second.ok ? second.value.done : null).toBe(true);
  expect(await messageRows(accountId)).toHaveLength(60);
  expect(await accountRow(accountId)).toMatchObject({
    backfill_page_token: null,
    backfill_status: "done",
  });
});

it("derives outbound direction when the mailbox is the sender", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  appendTo(
    boxes,
    "INBOX",
    headers("mine@example.com", daysAgo(3), "team@example.com"),
    "sent from the inbox folder",
  );
  await run(accountId, boxes);
  expect(await messageRows(accountId)).toEqual([
    { provider_message_id: "mine@example.com", direction: "outbound" },
  ]);
});

it("fails with E_IMAP_004 when the inbox folder state has vanished", async () => {
  const { accountId } = await seedAccount();
  await ctx.db.execute(sql`DELETE FROM email_account_folder_state WHERE account_id=${accountId}`);
  const result = await run(accountId, fakeBoxes(["INBOX"]));
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_004");
  expect(await accountRow(accountId)).toMatchObject({
    backfill_status: "failed",
    backfill_error_id: "E_IMAP_004",
  });
});

it("marks the import failed when the page throws instead of leaving it running", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  appendTo(boxes, "INBOX", headers("boom@example.com", daysAgo(2)), "boom");
  const session = fakeSession(boxes);
  vi.spyOn(session, "fetchUids").mockRejectedValue(new Error("fetch failed"));
  const result = await backfillImapMailbox(
    ctx.db,
    {
      accountId,
      credentials,
      host: "imap.example.com",
      folders,
      sinceDays: 90,
      signal: AbortSignal.timeout(8000),
    },
    { openSession: vi.fn(() => Promise.resolve(ok(session))) },
  );
  expect(result.ok).toBe(false);
  expect(await accountRow(accountId)).toMatchObject({
    backfill_status: "failed",
    backfill_error_id: "E_IMAP_016",
  });
});

it("restarts the window at the highest uid when uidvalidity changed", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  for (let i = 1; i <= 60; i++) {
    appendTo(boxes, "INBOX", headers(`m${i}@example.com`, daysAgo(1)), `body ${i}`);
  }
  await run(accountId, boxes);
  expect((await accountRow(accountId)).backfill_page_token).toBe("10");
  boxes.set("INBOX", { ...(boxes.get("INBOX") as FakeBox), uidValidity: 9 });
  for (let i = 0; i < 3; i++) await run(accountId, boxes);
  const rows = await messageRows(accountId);
  expect(rows).toHaveLength(60);
  expect(new Set(rows.map((r) => r.provider_message_id)).size).toBe(60);
});

it("does not resurrect an archived thread that the import encounters", async () => {
  const { accountId } = await seedAccount();
  const boxes = fakeBoxes(["INBOX"]);
  appendTo(boxes, "INBOX", headers("root@example.com", daysAgo(4)), "root");
  appendTo(
    boxes,
    "INBOX",
    [
      "Message-ID: <reply@example.com>",
      "References: <root@example.com>",
      `Date: ${daysAgo(3)}`,
      "From: customer@example.com",
      "To: team@example.com",
    ],
    "reply",
  );
  await run(accountId, boxes);
  const thread = (
    await ctx.db.execute(sql`SELECT id FROM email_threads WHERE account_id=${accountId}`)
  ).rows[0] as { id: string };
  await ctx.db.execute(sql`UPDATE email_threads SET archived_at=now() WHERE id=${thread.id}`);
  appendTo(
    boxes,
    "INBOX",
    [
      "Message-ID: <later@example.com>",
      "References: <root@example.com>",
      `Date: ${daysAgo(2)}`,
      "From: customer@example.com",
      "To: team@example.com",
    ],
    "later reply",
  );
  await run(accountId, boxes);
  const archived = (
    await ctx.db.execute(sql`SELECT archived_at FROM email_threads WHERE id=${thread.id}`)
  ).rows[0] as { archived_at: Date | null };
  expect(archived.archived_at).not.toBeNull();
  const threads = await ctx.db.execute(
    sql`SELECT id FROM email_threads WHERE account_id=${accountId}`,
  );
  expect(threads.rows).toHaveLength(1);
});
