import { sql } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { ok } from "@/types/result";
import { decryptToken, encryptToken } from "./crypto";
import { exchangeTeamMailbox } from "./teamMailboxConnect";
import { consumeTeamMailboxIntent, createTeamMailboxIntent } from "./teamMailboxIntent";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

const deps = (email: string) => ({
  exchangeCode: () =>
    Promise.resolve(ok({ accessToken: "access", refreshToken: "fresh", scopes: ["gmail.send"] })),
  fetchIdentity: () => Promise.resolve(ok({ email, emailVerified: true, hd: "example.com" })),
});

async function seedAdminSession(label: string): Promise<{ userId: string; sessionId: string }> {
  const user = await seedUser(ctx.db, { email: `${label}@example.com`, isAdmin: true });
  const res = await ctx.db.execute(sql`INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${`reconnect-${label}`}, ${user.id}, now() + interval '1 day') RETURNING id`);
  return { userId: user.id, sessionId: (res.rows[0] as { id: string }).id };
}

async function seedDisconnectedTeam(address: string): Promise<string> {
  const res = await ctx.db.execute(sql`
    INSERT INTO email_accounts (kind, email_address, display_name, status, refresh_token_enc)
    VALUES ('team', ${address}, 'Sales', 'disconnected', ${encryptToken("stale")})
    RETURNING id`);
  return (res.rows[0] as { id: string }).id;
}

async function tokenOf(id: string): Promise<string | null> {
  const res = await ctx.db.execute(
    sql`SELECT refresh_token_enc, status FROM email_accounts WHERE id=${id}`,
  );
  const row = res.rows[0] as { refresh_token_enc: Buffer };
  const token = decryptToken(row.refresh_token_enc);
  return token.ok ? token.value : null;
}

it("carries the reconnect target from intent creation through to its consumption", async () => {
  const signal = AbortSignal.timeout(8000);
  const { userId, sessionId } = await seedAdminSession("carry");
  const target = await seedDisconnectedTeam("carry-team@example.com");
  const intent = await createTeamMailboxIntent(
    ctx.db,
    { actorId: userId, sessionId, backfillDays: 90, reconnectAccountId: target },
    signal,
  );
  expect(intent.ok).toBe(true);
  if (!intent.ok) return;
  expect(await consumeTeamMailboxIntent(ctx.db, intent.value, sessionId, signal)).toEqual({
    backfillDays: 90,
    reconnectAccountId: target,
  });
});

it("refuses a reconnect intent for a mailbox that is not a team mailbox", async () => {
  const signal = AbortSignal.timeout(8000);
  const { userId, sessionId } = await seedAdminSession("personal-target");
  const res = await ctx.db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address) VALUES (${userId}, 'personal-target@example.com')
    RETURNING id`);
  const personal = (res.rows[0] as { id: string }).id;
  const intent = await createTeamMailboxIntent(
    ctx.db,
    { actorId: userId, sessionId, backfillDays: 90, reconnectAccountId: personal },
    signal,
  );
  expect(intent.ok ? null : intent.error.id).toBe("E_EMAIL_003");
});

it("rejects a reconnect signed in as another Google account, leaving every mailbox untouched", async () => {
  const signal = AbortSignal.timeout(8000);
  const { userId } = await seedAdminSession("mismatch");
  const target = await seedDisconnectedTeam("mismatch-team@example.com");
  const r = await exchangeTeamMailbox({
    db: ctx.db,
    actorId: userId,
    code: "code",
    backfillDays: 90,
    reconnectAccountId: target,
    deps: deps("someone-else@example.com"),
    signal,
  });
  expect(r.ok ? null : r.error.id).toBe("E_GMAIL_033");
  const created = await ctx.db.execute(
    sql`SELECT 1 FROM email_accounts WHERE email_address='someone-else@example.com'`,
  );
  expect(created.rows).toHaveLength(0);
  expect(await tokenOf(target)).toBe("stale");
});

it("reconnects the target mailbox when Google signs in as its own address", async () => {
  const signal = AbortSignal.timeout(8000);
  const { userId } = await seedAdminSession("match");
  const target = await seedDisconnectedTeam("match-team@example.com");
  const r = await exchangeTeamMailbox({
    db: ctx.db,
    actorId: userId,
    code: "code",
    backfillDays: 90,
    reconnectAccountId: target,
    deps: deps("Match-Team@example.com"),
    signal,
  });
  expect(r).toEqual({ ok: true, value: { accountId: target } });
  expect(await tokenOf(target)).toBe("fresh");
});

it("treats a reconnect state whose target does not parse as no intent at all", async () => {
  const signal = AbortSignal.timeout(8000);
  const { sessionId } = await seedAdminSession("malformed");
  const state = "team.reconnect.not-a-uuid.00000000-0000-4000-8000-000000000000";
  await ctx.db.execute(sql`INSERT INTO email_oauth_intents (state, session_id, backfill_days, expires_at)
    VALUES (${state}, ${sessionId}, 90, now() + interval '10 minutes')`);
  expect(await consumeTeamMailboxIntent(ctx.db, state, sessionId, signal)).toBeNull();
});

it("refuses a Google reconnect for a team mailbox that is not a Gmail mailbox", async () => {
  const signal = AbortSignal.timeout(8000);
  const { userId, sessionId } = await seedAdminSession("imap-target");
  const res = await ctx.db.execute(sql`
    INSERT INTO email_accounts (kind, provider, email_address, display_name, status)
    VALUES ('team', 'imap', 'imap-team@example.com', 'Support', 'disconnected') RETURNING id`);
  const imap = (res.rows[0] as { id: string }).id;
  const intent = await createTeamMailboxIntent(
    ctx.db,
    { actorId: userId, sessionId, backfillDays: 90, reconnectAccountId: imap },
    signal,
  );
  expect(intent.ok ? null : intent.error.id).toBe("E_EMAIL_003");
  const r = await exchangeTeamMailbox({
    db: ctx.db,
    actorId: userId,
    code: "code",
    backfillDays: 90,
    reconnectAccountId: imap,
    deps: deps("imap-team@example.com"),
    signal,
  });
  expect(r.ok ? null : r.error.id).toBe("E_EMAIL_003");
  const row = await ctx.db.execute(
    sql`SELECT status, refresh_token_enc FROM email_accounts WHERE id=${imap}`,
  );
  expect(row.rows[0]).toEqual({ status: "disconnected", refresh_token_enc: null });
});
