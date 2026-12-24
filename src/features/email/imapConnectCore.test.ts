import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, type Mock, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { err, ok } from "@/types/result";
import { softDisconnectMailbox } from "./disconnect";
import { connectImapMailbox, reconnectImapMailbox } from "./imapConnectCore";
import type { ImapProbe, ImapProbeFn } from "./provider/imapClient";
import { decryptImapCredentials } from "./provider/imapCredentials";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
let probe: Mock<ImapProbeFn>;
const enqueue = {
  sync: vi.fn(() => Promise.resolve()),
  backfill: vi.fn(() => Promise.resolve()),
};

function probeFolders(over: Partial<ImapProbe> = {}): ImapProbe {
  return {
    folders: [
      { path: "INBOX", attributes: ["\\Inbox"], uidValidity: 111, uidNext: 42 },
      { path: "Sent", attributes: ["\\Sent"], uidValidity: 222, uidNext: 7 },
      { path: "Trash", attributes: ["\\Trash"], uidValidity: 333, uidNext: 3 },
      { path: "Notes", attributes: [], uidValidity: null, uidNext: null },
    ],
    ...over,
  };
}

beforeAll(async () => {
  ctx = await makeTestDb();
  probe = vi.fn<ImapProbeFn>();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.db.execute(
    sql`TRUNCATE users, email_accounts, email_account_members, email_account_folder_state CASCADE`,
  );
  probe.mockReset();
  probe.mockImplementation(() => Promise.resolve(ok(probeFolders())));
  enqueue.sync.mockClear();
  enqueue.backfill.mockClear();
});

const args = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  allowedHosts: [],
  actorId: "",
  kind: "team" as const,
  host: "imap.example.com",
  port: 993,
  secure: true,
  smtpHost: "smtp.example.com",
  smtpPort: 465,
  address: "sales@example.com",
  username: "sales@example.com",
  password: "pw",
  allowSelfSigned: false,
  displayName: "Sales",
  backfillDays: 90,
  ...over,
});
const connect = (over: Record<string, unknown> = {}) =>
  connectImapMailbox(ctx.db, args(over), enqueue, AbortSignal.timeout(8000), { probe });

const accountRow = async (address: string) =>
  (await ctx.db.execute(sql`SELECT * FROM email_accounts WHERE email_address=${address}`)).rows[0];
const folderRows = async (accountId: string) =>
  (
    await ctx.db.execute(
      sql`SELECT folder, role, uidvalidity, last_uid FROM email_account_folder_state
      WHERE account_id=${accountId} ORDER BY folder`,
    )
  ).rows as { folder: string; role: string | null; uidvalidity: string; last_uid: string }[];

it("flag off returns IMAP_DISABLED and stores nothing", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const result = await connect({ enabled: false, actorId: admin.id });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_018");
  expect(await accountRow("sales@example.com")).toBeUndefined();
});

it("a non-admin team connect is denied with E_PERM_006", async () => {
  const user = await seedUser(ctx.db);
  const result = await connect({ actorId: user.id });
  expect(result.ok ? null : result.error.id).toBe("E_PERM_006");
  expect(await accountRow("sales@example.com")).toBeUndefined();
});

it("a personal connect with a foreign address is denied with E_AUTH_001", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  const result = await connect({
    actorId: user.id,
    kind: "personal",
    address: "other@example.com",
    username: "other@example.com",
  });
  expect(result.ok ? null : result.error.id).toBe("E_AUTH_001");
  expect(await accountRow("other@example.com")).toBeUndefined();
});

it("a personal connect is refused when the user already has a personal mailbox", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  await ctx.db.execute(
    sql`INSERT INTO email_accounts (user_id, email_address, provider) VALUES (${user.id}, 'me@example.com', 'gmail')`,
  );
  const result = await connect({
    actorId: user.id,
    kind: "personal",
    address: "me@example.com",
    username: "me@example.com",
  });
  expect(result.ok ? null : result.error.id).toBe("E_EMAIL_004");
});

it("an address already in use is rejected with E_GMAIL_027", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  await ctx.db.execute(
    sql`INSERT INTO email_accounts (kind, email_address, provider) VALUES ('team', 'sales@example.com', 'gmail')`,
  );
  const result = await connect({ actorId: admin.id, address: "SALES@example.com " });
  expect(result.ok ? null : result.error.id).toBe("E_GMAIL_027");
});

it("a probe login failure stores nothing and enqueues nothing", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  probe.mockImplementation(async () =>
    Promise.resolve(err(new AppError(ERROR_IDS.IMAP_LOGIN_FAILED, "denied", {}))),
  );
  const result = await connect({ actorId: admin.id });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_001");
  expect(await accountRow("sales@example.com")).toBeUndefined();
  expect(enqueue.sync).not.toHaveBeenCalled();
});

it("a probe without INBOX fails with E_IMAP_003 and stores nothing", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  probe.mockImplementation(async () =>
    Promise.resolve(
      ok({
        folders: [
          { path: "Sent", attributes: ["\\Sent"], uidValidity: 222, uidNext: 7 },
          { path: "Trash", attributes: ["\\Trash"], uidValidity: 333, uidNext: 3 },
        ],
      }),
    ),
  );
  const result = await connect({ actorId: admin.id });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_003");
  expect(await accountRow("sales@example.com")).toBeUndefined();
});

it("a team connect stores the account, capabilities, member and folder state", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const result = await connect({ actorId: admin.id });
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const row = await accountRow("sales@example.com");
  expect(row).toMatchObject({
    kind: "team",
    provider: "imap",
    provider_base_url: "imap.example.com",
    status: "connected",
    backfill_days: 90,
    display_name: "Sales",
    connected_by_user_id: admin.id,
  });
  expect(row?.user_id).toBeNull();
  expect(row?.provider_capabilities).toEqual({
    canTrash: true,
    maxRecipients: null,
    savesSentCopy: true,
    idempotentSend: false,
  });
  expect(decryptImapCredentials(row?.provider_credentials_enc as Buffer)).toEqual({
    ok: true,
    value: {
      username: "sales@example.com",
      password: "pw",
      allowSelfSigned: false,
      port: 993,
      secure: true,
      smtpSecure: true,
    },
  });
  const member = await ctx.db.execute(
    sql`SELECT 1 FROM email_account_members WHERE account_id=${result.value.accountId} AND user_id=${admin.id}`,
  );
  expect(member.rows).toHaveLength(1);
  expect(await folderRows(result.value.accountId)).toEqual([
    { folder: "INBOX", role: "inbox", uidvalidity: "111", last_uid: "41" },
    { folder: "Sent", role: "sent", uidvalidity: "222", last_uid: "6" },
    { folder: "Trash", role: "trash", uidvalidity: "333", last_uid: "2" },
  ]);
  expect(enqueue.sync).toHaveBeenCalledWith(result.value.accountId);
  expect(enqueue.backfill).toHaveBeenCalledWith(result.value.accountId);
});

it("a zero backfill window enqueues no backfill", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const result = await connect({ actorId: admin.id, backfillDays: 0 });
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const row = await accountRow("sales@example.com");
  expect(row?.backfill_days).toBeNull();
  expect(enqueue.sync).toHaveBeenCalledWith(result.value.accountId);
  expect(enqueue.backfill).not.toHaveBeenCalled();
});

it("a personal connect binds the session user and stores no member", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  const result = await connect({
    actorId: user.id,
    kind: "personal",
    address: "me@example.com",
    username: "me@example.com",
    displayName: null,
    backfillDays: 0,
  });
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const row = await accountRow("me@example.com");
  expect(row).toMatchObject({ kind: "personal", provider: "imap", user_id: user.id });
  expect(row?.display_name).toBeNull();
  expect(row?.connected_by_user_id).toBeNull();
  const member = await ctx.db.execute(
    sql`SELECT 1 FROM email_account_members WHERE account_id=${result.value.accountId}`,
  );
  expect(member.rows).toHaveLength(0);
  expect(enqueue.backfill).not.toHaveBeenCalled();
});

it("a personal connect hides detailed probe failures from a non-admin", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  probe.mockImplementation(async () =>
    Promise.resolve(
      err(new AppError(ERROR_IDS.IMAP_CERTIFICATE_REJECTED, "wrong TLS version", {})),
    ),
  );
  const result = await connect({
    actorId: user.id,
    kind: "personal",
    address: "me@example.com",
    username: "me@example.com",
    displayName: null,
    backfillDays: 0,
  });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_002");
  expect(result.ok ? null : result.error.context).toEqual({});
  expect(await accountRow("me@example.com")).toBeUndefined();
});

it("a personal connect keeps probe failure details for an admin", async () => {
  const admin = await seedUser(ctx.db, { email: "me@example.com", isAdmin: true });
  probe.mockImplementation(async () =>
    Promise.resolve(
      err(new AppError(ERROR_IDS.IMAP_CERTIFICATE_REJECTED, "certificate rejected", {})),
    ),
  );
  const result = await connect({
    actorId: admin.id,
    kind: "personal",
    address: "me@example.com",
    username: "me@example.com",
    displayName: null,
    backfillDays: 0,
  });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_013");
});

it("a personal reconnect hides detailed probe failures from a non-admin", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  const created = await connect({
    actorId: user.id,
    kind: "personal",
    address: "me@example.com",
    username: "me@example.com",
    displayName: null,
    backfillDays: 0,
  });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  probe.mockImplementation(async () =>
    Promise.resolve(
      err(new AppError(ERROR_IDS.IMAP_CERTIFICATE_REJECTED, "wrong TLS version", {})),
    ),
  );
  const result = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: user.id,
      kind: "personal",
      accountId: created.value.accountId,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 465,
      username: null,
      password: "fresh",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_002");
});

it("a mailbox without Sent and Trash maps to disabled capabilities", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  probe.mockImplementation(async () =>
    Promise.resolve(
      ok({ folders: [{ path: "INBOX", attributes: ["\\Inbox"], uidValidity: 5, uidNext: 1 }] }),
    ),
  );
  const result = await connect({ actorId: admin.id });
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  const row = await accountRow("sales@example.com");
  expect(row?.provider_capabilities).toEqual({
    canTrash: false,
    maxRecipients: null,
    savesSentCopy: false,
    idempotentSend: false,
  });
  expect(await folderRows(result.value.accountId)).toEqual([
    { folder: "INBOX", role: "inbox", uidvalidity: "5", last_uid: "0" },
  ]);
});

it("reconnect rotates the password and restores an errored mailbox", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const created = await connect({ actorId: admin.id });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const accountId = created.value.accountId;
  enqueue.sync.mockClear();
  enqueue.backfill.mockClear();
  await ctx.db.execute(
    sql`UPDATE email_accounts SET status='error', last_error_id='E_IMAP_001' WHERE id=${accountId}`,
  );
  const reconnected = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: admin.id,
      kind: "team",
      accountId,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 465,
      username: null,
      password: "fresh",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(reconnected.ok).toBe(true);
  const row = await accountRow("sales@example.com");
  expect(row?.status).toBe("connected");
  expect(row?.last_error_id).toBeNull();
  expect(decryptImapCredentials(row?.provider_credentials_enc as Buffer)).toEqual({
    ok: true,
    value: {
      username: "sales@example.com",
      password: "fresh",
      allowSelfSigned: false,
      port: 993,
      secure: true,
      smtpSecure: true,
    },
  });
  expect(enqueue.sync).toHaveBeenCalledWith(accountId);
  expect(enqueue.backfill).not.toHaveBeenCalled();
});

it("reconnect keeps the stored cursor when UIDVALIDITY is unchanged so missed mail syncs", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const created = await connect({ actorId: admin.id });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const accountId = created.value.accountId;
  probe.mockImplementation(async () =>
    Promise.resolve(
      ok({
        folders: [
          { path: "INBOX", attributes: ["\\Inbox"], uidValidity: 111, uidNext: 60 },
          { path: "Sent", attributes: ["\\Sent"], uidValidity: 222, uidNext: 9 },
          { path: "Trash", attributes: ["\\Trash"], uidValidity: 333, uidNext: 4 },
        ],
      }),
    ),
  );
  const reconnected = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: admin.id,
      kind: "team",
      accountId,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 465,
      username: null,
      password: "pw",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(reconnected.ok).toBe(true);
  expect(await folderRows(accountId)).toEqual([
    { folder: "INBOX", role: "inbox", uidvalidity: "111", last_uid: "41" },
    { folder: "Sent", role: "sent", uidvalidity: "222", last_uid: "6" },
    { folder: "Trash", role: "trash", uidvalidity: "333", last_uid: "2" },
  ]);
  expect(enqueue.sync).toHaveBeenCalledWith(accountId);
});

it("reconnect keeps a stored login that differs from the mailbox address", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const created = await connect({ actorId: admin.id, username: "imap-login@example.com" });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const reconnected = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: admin.id,
      kind: "team",
      accountId: created.value.accountId,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 587,
      smtpSecure: false,
      username: null,
      password: "fresh",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(reconnected.ok).toBe(true);
  const row = await accountRow("sales@example.com");
  const stored = decryptImapCredentials(row?.provider_credentials_enc as Buffer);
  expect(stored.ok ? stored.value.username : null).toBe("imap-login@example.com");
});

it("reconnect refuses a gmail mailbox with E_EMAIL_003", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const row = (
    await ctx.db.execute(
      sql`INSERT INTO email_accounts (kind, email_address, provider) VALUES ('team', 'g2@example.com', 'gmail') RETURNING id`,
    )
  ).rows[0] as { id: string };
  const result = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: admin.id,
      kind: "team",
      accountId: row.id,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 465,
      username: null,
      password: "fresh",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(result.ok ? null : result.error.id).toBe("E_EMAIL_003");
});

it("reconnect prunes folders that disappeared from the server", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const created = await connect({ actorId: admin.id });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const accountId = created.value.accountId;
  probe.mockImplementation(async () =>
    Promise.resolve(
      ok({
        folders: [
          { path: "INBOX", attributes: ["\\Inbox"], uidValidity: 9, uidNext: 50 },
          { path: "Trash", attributes: ["\\Trash"], uidValidity: 333, uidNext: 3 },
        ],
      }),
    ),
  );
  const reconnected = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: admin.id,
      kind: "team",
      accountId,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 465,
      username: null,
      password: "pw",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(reconnected.ok).toBe(true);
  const row = await accountRow("sales@example.com");
  expect(row?.provider_capabilities).toMatchObject({ savesSentCopy: false });
  expect(await folderRows(accountId)).toEqual([
    { folder: "INBOX", role: "inbox", uidvalidity: "9", last_uid: "49" },
    { folder: "Trash", role: "trash", uidvalidity: "333", last_uid: "2" },
  ]);
});

it("a personal reconnect by a different user is denied", async () => {
  const owner = await seedUser(ctx.db, { email: "me@example.com" });
  const stranger = await seedUser(ctx.db, { email: "other@example.com" });
  const created = await connect({
    actorId: owner.id,
    kind: "personal",
    address: "me@example.com",
    username: "me@example.com",
    backfillDays: 0,
  });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const result = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: stranger.id,
      kind: "personal",
      accountId: created.value.accountId,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 465,
      username: null,
      password: "fresh",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(result.ok ? null : result.error.id).toBe("E_PERM_001");
});

it("reconnect re-stores credentials after a disconnect cleared them", async () => {
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const created = await connect({ actorId: admin.id });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const accountId = created.value.accountId;
  await softDisconnectMailbox(ctx.db, accountId, AbortSignal.timeout(8000));
  const cleared = await accountRow("sales@example.com");
  expect(cleared?.provider_credentials_enc).toBeNull();
  const reconnected = await reconnectImapMailbox(
    ctx.db,
    {
      enabled: true,
      allowedHosts: [],
      actorId: admin.id,
      kind: "team",
      accountId,
      host: "imap.example.com",
      port: 993,
      secure: true,
      smtpHost: "smtp.example.com",
      smtpPort: 465,
      username: null,
      password: "again",
      allowSelfSigned: false,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(reconnected.ok).toBe(true);
  const row = await accountRow("sales@example.com");
  expect(row?.status).toBe("connected");
  expect(decryptImapCredentials(row?.provider_credentials_enc as Buffer)).toEqual({
    ok: true,
    value: {
      username: "sales@example.com",
      password: "again",
      allowSelfSigned: false,
      port: 993,
      secure: true,
      smtpSecure: true,
    },
  });
});
