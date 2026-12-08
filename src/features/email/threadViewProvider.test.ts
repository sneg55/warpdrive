import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { seedAgenticMailbox } from "./agentic.test-helpers";
import { getThread } from "./emailReads";
import { encryptImapCredentials } from "./provider/imapCredentials";
import { seedTeamMailbox, teamActor } from "./teamMailbox.test-helpers";

const imapCredentials = {
  username: "team@example.com",
  password: "secret",
  allowSelfSigned: true,
  port: 993,
  secure: true,
};

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

it("getThread reports canTrash so the UI can gate trash support per provider", async () => {
  const signal = AbortSignal.timeout(8000);
  const member = await seedUser(ctx.db);
  const gmail = await seedTeamMailbox(ctx.db, [member.id], signal);
  const agenticId = await seedAgenticMailbox(
    ctx.db,
    { address: "provider@example.com", baseUrl: "http://localhost:1", memberIds: [member.id] },
    signal,
  );
  const thread = (
    await ctx.db.execute(sql`INSERT INTO email_threads (account_id, provider_thread_id, subject, last_message_at)
      VALUES (${agenticId}, 'ag-1', 'Hi', now()) RETURNING id`)
  ).rows[0] as { id: string };
  const read = (threadId: string) =>
    getThread(ctx.db, { actor: teamActor(member.id), threadId, allowRemote: false }, signal);
  const agentic = await read(thread.id);
  const plain = await read(gmail.threadId);
  expect(agentic.ok ? agentic.value.canTrash : null).toBe(false);
  expect(plain.ok ? plain.value.canTrash : null).toBe(true);
});

it("getThread reports per-mailbox imap capabilities over the static default", async () => {
  const signal = AbortSignal.timeout(8000);
  const admin = await seedUser(ctx.db, { isAdmin: true });
  const account = (
    await ctx.db.execute(sql`
      INSERT INTO email_accounts (kind, email_address, connected_by_user_id, provider,
        provider_base_url, provider_credentials_enc, provider_capabilities, status)
      VALUES ('team', 'imap-team@example.com', ${admin.id}, 'imap', 'imap.example.com',
        ${encryptImapCredentials(imapCredentials)},
        '{"canTrash":true,"maxRecipients":null,"savesSentCopy":true,"idempotentSend":false}'::jsonb,
        'connected')
      RETURNING id`)
  ).rows[0] as { id: string };
  await ctx.db.execute(
    sql`INSERT INTO email_account_members (account_id, user_id) VALUES (${account.id}, ${admin.id})`,
  );
  const thread = (
    await ctx.db.execute(sql`INSERT INTO email_threads (account_id, provider_thread_id, subject, last_message_at)
      VALUES (${account.id}, 'imap-1', 'Hi', now()) RETURNING id`)
  ).rows[0] as { id: string };
  const read = await getThread(
    ctx.db,
    { actor: teamActor(admin.id), threadId: thread.id, allowRemote: false },
    signal,
  );
  expect(read.ok ? read.value.canTrash : null).toBe(true);
});
