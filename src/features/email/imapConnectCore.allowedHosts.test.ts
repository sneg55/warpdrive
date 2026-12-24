import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { connectImapMailbox, reconnectImapMailbox } from "./imapConnectCore";
import type { ImapProbeFn } from "./provider/imapClient";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
const enqueue = { sync: () => Promise.resolve(), backfill: () => Promise.resolve() };
const probe = vi.fn<ImapProbeFn>(() =>
  Promise.resolve(
    ok({ folders: [{ path: "INBOX", attributes: ["\\Inbox"], uidValidity: 1, uidNext: 1 }] }),
  ),
);

beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});
beforeEach(async () => {
  await ctx.db.execute(sql`TRUNCATE users, email_accounts CASCADE`);
  probe.mockClear();
});

const server = {
  enabled: true,
  host: "imap.example.com",
  port: 993,
  secure: true,
  smtpHost: "smtp.example.com",
  smtpPort: 465,
  password: "pw",
  allowSelfSigned: false,
};

function connect(actorId: string, over: Partial<typeof server> & { allowedHosts: string[] }) {
  return connectImapMailbox(
    ctx.db,
    {
      ...server,
      ...over,
      actorId,
      kind: "personal",
      address: "me@example.com",
      username: "me@example.com",
      displayName: null,
      backfillDays: 0,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
}

it("refuses an IMAP host outside the list without opening a connection", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  const result = await connect(user.id, { host: "10.0.0.5", allowedHosts: ["*.example.com"] });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_019");
  expect(probe).not.toHaveBeenCalled();
});

it("refuses an SMTP host outside the list", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  const result = await connect(user.id, { smtpHost: "10.0.0.5", allowedHosts: ["*.example.com"] });
  expect(result.ok ? null : result.error.id).toBe("E_IMAP_019");
  expect(probe).not.toHaveBeenCalled();
});

it("connects to listed hosts, then refuses a reconnect that moves to an unlisted one", async () => {
  const user = await seedUser(ctx.db, { email: "me@example.com" });
  const connected = await connect(user.id, { allowedHosts: ["*.example.com"] });
  if (!connected.ok) throw connected.error;
  probe.mockClear();

  const moved = await reconnectImapMailbox(
    ctx.db,
    {
      ...server,
      host: "localhost",
      allowedHosts: ["*.example.com"],
      actorId: user.id,
      kind: "personal",
      accountId: connected.value.accountId,
      username: null,
    },
    enqueue,
    AbortSignal.timeout(8000),
    { probe },
  );
  expect(moved.ok ? null : moved.error.id).toBe("E_IMAP_019");
  expect(probe).not.toHaveBeenCalled();
});
