import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { resolveAttachmentDownload } from "./attachmentDownload";
import { syncImapMailbox } from "./imapSync";
import { appendTo, fakeBoxes, fakeSession } from "./provider/imap-fake-session.test-helpers";
import { encryptImapCredentials, type ImapCredentials } from "./provider/imapCredentials";
import { type ImapProviderConfig, imapProvider } from "./provider/imapProvider";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;

const credentials: ImapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: true,
  port: 993,
  secure: true,
};

const multipart = [
  "Message-ID: <with-file@example.com>",
  "From: customer@example.com",
  "To: team@example.com",
  "Subject: report",
  "Date: Mon, 07 Apr 2025 10:00:00 +0000",
  "MIME-Version: 1.0",
  'Content-Type: multipart/mixed; boundary="BOUND"',
  "",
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
].join("\r\n");

async function seedAccount() {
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
    VALUES (${accountId}, 'INBOX', 'inbox', '7', '0')
  `);
  return { accountId, admin };
}

function config(): ImapProviderConfig {
  return {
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
  };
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

it("returns the attachment bytes by re-reading the message source", async () => {
  const boxes = fakeBoxes(["INBOX", "Sent", "Trash"]);
  appendTo(boxes, "INBOX", ["Message-ID: <with-file@example.com>"], "");
  const uid = [...(boxes.get("INBOX")?.bodies.keys() ?? [])][0] ?? 1;
  boxes
    .get("INBOX")
    ?.bodies.set(
      uid,
      Buffer.from(
        multipart.replace(
          "Message-ID: <with-file@example.com>",
          "Message-ID: <with-file@example.com>",
        ),
        "utf8",
      ),
    );
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(fakeSession(boxes))),
    sendSmtp: vi.fn(),
  });
  const data = await provider.getAttachment({
    messageId: "with-file@example.com",
    attachmentId: "1",
    providerFolder: "INBOX",
    providerUid: uid,
    signal: AbortSignal.timeout(8000),
  });
  expect(data.ok).toBe(true);
  if (!data.ok) return;
  expect(Buffer.from(data.value.dataBase64, "base64url").toString("utf8")).toBe("hello world!");
});

it("fails typed when the attachment index is out of range", async () => {
  const boxes = fakeBoxes(["INBOX", "Sent", "Trash"]);
  appendTo(boxes, "INBOX", ["Message-ID: <with-file@example.com>"], "");
  const uid = [...(boxes.get("INBOX")?.bodies.keys() ?? [])][0] ?? 1;
  boxes.get("INBOX")?.bodies.set(uid, Buffer.from(multipart, "utf8"));
  const provider = imapProvider(config(), {
    openSession: () => Promise.resolve(ok(fakeSession(boxes))),
    sendSmtp: vi.fn(),
  });
  const data = await provider.getAttachment({
    messageId: "with-file@example.com",
    attachmentId: "9",
    providerFolder: "INBOX",
    providerUid: uid,
    signal: AbortSignal.timeout(8000),
  });
  expect(data.ok ? null : data.error.id).toBe("E_IMAP_014");
});

it("downloads an imported attachment end to end through the resolved provider", async () => {
  const { accountId, admin } = await seedAccount();
  const boxes = fakeBoxes(["INBOX", "Sent", "Trash"]);
  appendTo(boxes, "INBOX", ["Message-ID: <with-file@example.com>"], "");
  const uid = [...(boxes.get("INBOX")?.bodies.keys() ?? [])][0] ?? 1;
  boxes.get("INBOX")?.bodies.set(uid, Buffer.from(multipart, "utf8"));
  await syncImapMailbox(
    ctx.db,
    { accountId, credentials, host: "imap.example.com", signal: AbortSignal.timeout(8000) },
    { openSession: vi.fn(() => Promise.resolve(ok(fakeSession(boxes)))) },
  );
  const attachment = (
    await ctx.db.execute(
      sql`SELECT id FROM email_message_attachments WHERE account_id=${accountId}`,
    )
  ).rows[0] as { id: string };
  const result = await resolveAttachmentDownload(
    ctx.db,
    {
      resolveClient: () =>
        Promise.resolve(
          ok(
            imapProvider(config(), {
              openSession: () => Promise.resolve(ok(fakeSession(boxes))),
              sendSmtp: vi.fn(),
            }),
          ),
        ),
    },
    { actor: { id: admin.id } as never, attachmentId: attachment.id },
    AbortSignal.timeout(8000),
  );
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.value.filename).toBe("report.pdf");
  expect(result.value.bytes.toString("utf8")).toBe("hello world!");
});
