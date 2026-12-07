import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { err, ok } from "@/types/result";
import { syncImapMailbox } from "./imapSync";
import type { ImapSession } from "./provider/imapClient";
import { encryptImapCredentials, type ImapCredentials } from "./provider/imapCredentials";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: true,
  port: 993,
  secure: true,
};

class FakeMailbox {
  uidValidity = 5;
  private nextUid = 1;
  private readonly messages = new Map<number, Buffer>();

  get uidNext(): number {
    return this.nextUid;
  }

  append(headers: string[], body: string): number {
    const uid = this.nextUid;
    this.nextUid += 1;
    this.messages.set(uid, Buffer.from([...headers, "", body].join("\r\n"), "utf8"));
    return uid;
  }

  session(): ImapSession {
    return {
      mailboxInfo: () =>
        Promise.resolve(ok({ uidValidity: BigInt(this.uidValidity), uidNext: this.uidNext })),
      fetchSince: (_folder, afterUid, limit) =>
        Promise.resolve(
          ok(
            [...this.messages.entries()]
              .filter(([uid]) => uid > afterUid)
              .sort(([a], [b]) => a - b)
              .slice(0, limit)
              .map(([uid, source]) => ({ uid, source })),
          ),
        ),
      append: () => Promise.resolve(ok(undefined)),
      logout: () => Promise.resolve(),
    };
  }
}

function message(id: string, extra: string[] = []): { headers: string[]; body: string } {
  return {
    headers: [
      `Message-ID: <${id}>`,
      "From: sender@example.com",
      "To: team@example.com",
      "Subject: hello",
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
      ...extra,
    ],
    body: "some body",
  };
}

async function seedAccount(status = "connected"): Promise<string> {
  const user = await seedUser(ctx.db, { isAdmin: true });
  const account = await ctx.db.execute(sql`
    INSERT INTO email_accounts (kind, email_address, connected_by_user_id, provider,
      provider_base_url, provider_credentials_enc, provider_capabilities, status)
    VALUES ('team', 'team@example.com', ${user.id}, 'imap', 'imap.example.com',
      ${encryptImapCredentials(credentials)}, '{"canTrash":true,"maxRecipients":null,"savesSentCopy":true,"idempotentSend":false}'::jsonb, ${status})
    RETURNING id
  `);
  const accountId = (account.rows[0] as { id: string }).id;
  await ctx.db.execute(
    sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${accountId}, ${user.id})`,
  );
  await ctx.db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid)
    VALUES (${accountId}, 'INBOX', 'inbox', '5', '0')
  `);
  return accountId;
}

async function seedFolderState(
  accountId: string,
  uidvalidity: string,
  lastUid: string,
): Promise<void> {
  await ctx.db.execute(sql`
    UPDATE email_account_folder_state SET uidvalidity=${uidvalidity}, last_uid=${lastUid}
    WHERE account_id=${accountId} AND folder='INBOX'
  `);
}

async function messageRows(accountId: string) {
  return (
    await ctx.db.execute(sql`
      SELECT provider_message_id, provider_folder, provider_uid, thread_id, direction
      FROM email_messages WHERE account_id=${accountId} ORDER BY provider_uid
    `)
  ).rows as {
    provider_message_id: string;
    provider_folder: string | null;
    provider_uid: string | null;
    thread_id: string;
    direction: string;
  }[];
}

async function folderStateRow(accountId: string) {
  return (
    await ctx.db.execute(sql`
      SELECT uidvalidity, last_uid FROM email_account_folder_state
      WHERE account_id=${accountId} AND folder='INBOX'
    `)
  ).rows[0] as { uidvalidity: string; last_uid: string };
}

async function accountSyncRow(accountId: string) {
  return (
    await ctx.db.execute(
      sql`SELECT last_sync_at, last_error_id FROM email_accounts WHERE id=${accountId}`,
    )
  ).rows[0] as { last_sync_at: Date | null; last_error_id: string | null };
}

beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.db.execute(
    sql`TRUNCATE users, email_accounts, email_account_members, email_account_folder_state, email_threads, email_messages CASCADE`,
  );
});

it("applies a new message and advances the folder cursor", async () => {
  const accountId = await seedAccount();
  const box = new FakeMailbox();
  const m1 = message("m1@example.com");
  box.append(m1.headers, m1.body);
  const openSession = vi.fn(() => Promise.resolve(ok(box.session())));

  const result = await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession },
  );
  expect(result.ok ? result.value.applied : null).toBe(1);
  expect(await messageRows(accountId)).toEqual([
    {
      provider_message_id: "m1@example.com",
      provider_folder: "INBOX",
      provider_uid: "1",
      thread_id: expect.any(String),
      direction: "inbound",
    },
  ]);
  expect(await folderStateRow(accountId)).toEqual({ uidvalidity: "5", last_uid: "1" });
  expect((await accountSyncRow(accountId)).last_sync_at).not.toBeNull();
});

it("applies nothing new on a second tick", async () => {
  const accountId = await seedAccount();
  const box = new FakeMailbox();
  const m1 = message("m1@example.com");
  box.append(m1.headers, m1.body);
  const deps = { openSession: vi.fn(() => Promise.resolve(ok(box.session()))) };
  const args = {
    accountId,
    credentials,
    host: "imap.example.com",
    signal: AbortSignal.timeout(8000),
  };
  await syncImapMailbox(ctx.db, args, deps);
  const second = await syncImapMailbox(ctx.db, args, deps);
  expect(second.ok ? second.value.applied : null).toBe(0);
  expect(await messageRows(accountId)).toHaveLength(1);
});

it("rescans without duplicating rows when uidvalidity changes", async () => {
  const accountId = await seedAccount();
  const box = new FakeMailbox();
  const m1 = message("m1@example.com");
  box.append(m1.headers, m1.body);
  const deps = { openSession: vi.fn(() => Promise.resolve(ok(box.session()))) };
  const args = {
    accountId,
    credentials,
    host: "imap.example.com",
    signal: AbortSignal.timeout(8000),
  };
  await syncImapMailbox(ctx.db, args, deps);
  box.uidValidity = 6;
  await seedFolderState(accountId, "5", "1");
  const second = await syncImapMailbox(ctx.db, args, deps);
  expect(second.ok ? second.value.applied : null).toBe(0);
  expect(await messageRows(accountId)).toHaveLength(1);
  expect(await folderStateRow(accountId)).toEqual({ uidvalidity: "6", last_uid: "1" });
});

it("threads a reply into the parent thread via references", async () => {
  const accountId = await seedAccount();
  const box = new FakeMailbox();
  const parent = message("parent@example.com");
  box.append(parent.headers, parent.body);
  const reply = message("reply@example.com", ["References: <parent@example.com>"]);
  box.append(reply.headers, reply.body);
  const result = await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(box.session()))) },
  );
  expect(result.ok ? result.value.applied : null).toBe(2);
  const rows = await messageRows(accountId);
  expect(rows).toHaveLength(2);
  expect(rows[0]?.thread_id).toBe(rows[1]?.thread_id);
  const threads = (
    await ctx.db.execute(
      sql`SELECT provider_thread_id FROM email_threads WHERE account_id=${accountId}`,
    )
  ).rows;
  expect(threads).toHaveLength(1);
  expect((threads[0] as { provider_thread_id: string }).provider_thread_id).toBe(
    "parent@example.com",
  );
});

it("opens its own thread when a message has no threading headers", async () => {
  const accountId = await seedAccount();
  const box = new FakeMailbox();
  for (const id of ["solo1@example.com", "solo2@example.com"]) {
    const m = message(id);
    box.append(m.headers, m.body);
  }
  await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(box.session()))) },
  );
  const threads = (
    await ctx.db.execute(
      sql`SELECT provider_thread_id FROM email_threads WHERE account_id=${accountId}`,
    )
  ).rows;
  expect(
    threads.map((r) => (r as { provider_thread_id: string }).provider_thread_id).sort(),
  ).toEqual(["solo1@example.com", "solo2@example.com"]);
});

it("caps a tick at four batches and the next tick continues", async () => {
  const accountId = await seedAccount();
  const box = new FakeMailbox();
  for (let i = 1; i <= 250; i++) {
    const m = message(`bulk${i}@example.com`);
    box.append(m.headers, m.body);
  }
  const deps = { openSession: vi.fn(() => Promise.resolve(ok(box.session()))) };
  const args = {
    accountId,
    credentials,
    host: "imap.example.com",
    signal: AbortSignal.timeout(8000),
  };
  const first = await syncImapMailbox(ctx.db, args, deps);
  expect(first.ok ? first.value.applied : null).toBe(200);
  expect(await folderStateRow(accountId)).toEqual({ uidvalidity: "5", last_uid: "200" });
  const second = await syncImapMailbox(ctx.db, args, deps);
  expect(second.ok ? second.value.applied : null).toBe(50);
  expect(await messageRows(accountId)).toHaveLength(250);
});

it("skips a disconnected account without opening a session", async () => {
  const accountId = await seedAccount("disconnected");
  const openSession = vi.fn();
  const result = await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession },
  );
  expect(result.ok ? result.value.applied : null).toBe(0);
  expect(openSession).not.toHaveBeenCalled();
});

it("returns the classified error when the session cannot open", async () => {
  const accountId = await seedAccount();
  const result = await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    {
      openSession: () =>
        Promise.resolve(
          err(new AppError(ERROR_IDS.IMAP_CONNECTION_FAILED, "imap connection failed", {})),
        ),
    },
  );
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_002");
});

it("anchors a missing folder state at the live uidnext so existing mail stays backfill work", async () => {
  const accountId = await seedAccount();
  await ctx.db.execute(sql`DELETE FROM email_account_folder_state WHERE account_id=${accountId}`);
  const box = new FakeMailbox();
  for (const id of ["m1@example.com", "m2@example.com"]) {
    const m = message(id);
    box.append(m.headers, m.body);
  }
  const deps = { openSession: vi.fn(() => Promise.resolve(ok(box.session()))) };
  const args = {
    accountId,
    credentials,
    host: "imap.example.com",
    signal: AbortSignal.timeout(8000),
  };
  const first = await syncImapMailbox(ctx.db, args, deps);
  expect(first.ok ? first.value.applied : null).toBe(0);
  expect(await folderStateRow(accountId)).toEqual({ uidvalidity: "5", last_uid: "2" });
  const late = message("m3@example.com");
  box.append(late.headers, late.body);
  const second = await syncImapMailbox(ctx.db, args, deps);
  expect(second.ok ? second.value.applied : null).toBe(1);
});
