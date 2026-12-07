import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { encryptToken } from "./crypto";
import { encryptImapCredentials } from "./provider/imapCredentials";
import { backfillSource, enqueuePendingBackfill } from "./teamBackfillJobs";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;

async function accountWith(
  provider: string,
  columns: string[],
  values: unknown[],
): Promise<string> {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const cols = sql.join(
    columns.map((c) => sql.raw(c)),
    sql`, `,
  );
  const vals = sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  );
  const account = await ctx.db.execute(sql`
    INSERT INTO email_accounts (kind, email_address, connected_by_user_id, provider, backfill_days, ${cols})
    VALUES ('team', 'team@example.com', ${admin.id}, ${provider}, 30, ${vals})
    RETURNING id
  `);
  const accountId = (account.rows[0] as { id: string }).id;
  await ctx.db.execute(
    sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${accountId}, ${admin.id})`,
  );
  return accountId;
}

function imapAccount(): Promise<string> {
  return accountWith(
    "imap",
    ["provider_base_url", "provider_credentials_enc"],
    ["imap.example.com", encryptToken("blob")],
  );
}

beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.db.execute(
    sql`TRUNCATE users, email_accounts, email_account_members, email_account_folder_state CASCADE`,
  );
});

it("enqueues backfill for an imap mailbox with a folder-state cursor", async () => {
  const accountId = await imapAccount();
  await ctx.db.execute(sql`
    INSERT INTO email_account_folder_state (account_id, folder, role, uidvalidity, last_uid)
    VALUES (${accountId}, 'INBOX', 'inbox', '5', '42')
  `);
  const enqueue = vi.fn();
  await enqueuePendingBackfill(ctx.db, accountId, enqueue, AbortSignal.timeout(8000));
  expect(enqueue).toHaveBeenCalledWith(accountId, expect.any(AbortSignal));
});

it("does not enqueue backfill for an imap mailbox without a folder-state cursor", async () => {
  const accountId = await imapAccount();
  const enqueue = vi.fn();
  await enqueuePendingBackfill(ctx.db, accountId, enqueue, AbortSignal.timeout(8000));
  expect(enqueue).not.toHaveBeenCalled();
});

it("still enqueues backfill for a gmail mailbox with a history cursor", async () => {
  const accountId = await accountWith("gmail", ["last_history_id"], ["12345"]);
  const enqueue = vi.fn();
  await enqueuePendingBackfill(ctx.db, accountId, enqueue, AbortSignal.timeout(8000));
  expect(enqueue).toHaveBeenCalledWith(accountId, expect.any(AbortSignal));
});

it("still enqueues backfill for an agentic mailbox with a provider cursor", async () => {
  const accountId = await accountWith(
    "agentic_inbox",
    ["provider_base_url", "provider_credentials_enc", "provider_cursor"],
    ["https://agentic.example.com", encryptToken("blob"), "7"],
  );
  const enqueue = vi.fn();
  await enqueuePendingBackfill(ctx.db, accountId, enqueue, AbortSignal.timeout(8000));
  expect(enqueue).toHaveBeenCalledWith(accountId, expect.any(AbortSignal));
});

it("does not enqueue backfill for an agentic mailbox without a provider cursor", async () => {
  const accountId = await accountWith(
    "agentic_inbox",
    ["provider_base_url", "provider_credentials_enc"],
    ["https://agentic.example.com", encryptToken("blob")],
  );
  const enqueue = vi.fn();
  await enqueuePendingBackfill(ctx.db, accountId, enqueue, AbortSignal.timeout(8000));
  expect(enqueue).not.toHaveBeenCalled();
});

it("resolves an imap mailbox to the registry provider for the history import", async () => {
  const accountId = await accountWith(
    "imap",
    ["provider_base_url", "provider_credentials_enc"],
    [
      "imap.example.com",
      encryptImapCredentials({
        username: "team@example.com",
        password: "secret",
        allowSelfSigned: true,
        port: 993,
        secure: true,
      }),
    ],
  );
  const source = await backfillSource(ctx.db, accountId, AbortSignal.timeout(8000));
  expect(source.ok ? source.value.provider.kind : null).toBe("imap");
});
