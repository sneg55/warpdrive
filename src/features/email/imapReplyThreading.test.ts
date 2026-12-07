import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { syncImapMailbox } from "./imapSync";
import { appendTo, fakeBoxes, fakeSession } from "./provider/imap-fake-session.test-helpers";
import { encryptImapCredentials, type ImapCredentials } from "./provider/imapCredentials";
import { parseImapSource } from "./provider/imapParse";
import { imapProvider } from "./provider/imapProvider";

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
      provider_base_url, smtp_host, smtp_port, provider_credentials_enc, status)
    VALUES ('team', 'team@example.com', ${admin.id}, 'imap', 'imap.example.com',
      'smtp.example.com', 465, ${encryptImapCredentials(credentials)}, 'connected')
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
    sql`TRUNCATE users, email_accounts, email_account_members, email_account_folder_state,
      email_threads, email_messages, email_message_attachments CASCADE`,
  );
});

it("stores the references chain of an imported message", async () => {
  const accountId = await seedAccount();
  const boxes = fakeBoxes(["INBOX", "Sent"]);
  appendTo(
    boxes,
    "INBOX",
    [
      "Message-ID: <child@example.com>",
      "In-Reply-To: <parent@example.com>",
      "References: <root@example.com> <parent@example.com>",
      "From: customer@example.com",
      "To: team@example.com",
      "Subject: hi",
      "Date: Mon, 07 Apr 2025 10:00:00 +0000",
    ],
    "hi",
  );
  await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(fakeSession(boxes)))) },
  );
  const row = (
    await ctx.db.execute(
      sql`SELECT provider_references, provider_in_reply_to FROM email_messages WHERE account_id=${accountId}`,
    )
  ).rows[0];
  expect(row).toEqual({
    provider_references: "<root@example.com> <parent@example.com>",
    provider_in_reply_to: "<parent@example.com>",
  });
});

it("builds reply headers from the stored chain instead of starting a new thread", async () => {
  const provider = imapProvider(
    {
      host: "imap.example.com",
      credentials,
      storedCapabilities: {
        canTrash: true,
        maxRecipients: null,
        savesSentCopy: true,
        idempotentSend: false,
      },
      smtp: { host: "smtp.example.com", port: 465 },
      folders: { inbox: "INBOX", sent: "Sent", trash: "Trash" },
    },
    {
      openSession: () => Promise.resolve(ok(fakeSession(fakeBoxes(["INBOX", "Sent"])))),
      sendSmtp: vi.fn(),
    },
  );
  const headers = await provider.replyHeaders({
    parentProviderMessageId: "parent@example.com",
    parentReferences: "<root@example.com> <parent@example.com>",
    signal: AbortSignal.timeout(8000),
  });
  expect(headers).toEqual({
    inReplyTo: "<parent@example.com>",
    references: "<root@example.com> <parent@example.com>",
  });
});

it("keeps an imported reply in the parent thread when the chain is present", async () => {
  const parsed = await parseImapSource({
    folder: "INBOX",
    uidValidity: "7",
    uid: 3,
    source: Buffer.from(
      [
        "Message-ID: <child@example.com>",
        "References: <root@example.com> <parent@example.com>",
        "From: customer@example.com",
        "Date: Mon, 07 Apr 2025 10:00:00 +0000",
        "",
        "hi",
      ].join("\r\n"),
      "utf8",
    ),
  });
  expect(parsed.threadId).toBe("root@example.com");
  expect(parsed.providerReferences).toBe("<root@example.com> <parent@example.com>");
});
