import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { EMAIL_PROVIDER } from "@/constants/email";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { seedAgenticMailbox } from "../agentic.test-helpers";
import { encryptToken } from "../crypto";
import { encryptImapCredentials, type ImapCredentials } from "./imapCredentials";
import { providerFactories, resolveProvider } from "./resolveProvider";

const imapCredentials: ImapCredentials = {
  username: "u@example.com",
  password: "p",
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
afterEach(() => {
  vi.unstubAllGlobals();
});

async function gmailAccount(refresh: string | null): Promise<string> {
  const u = await seedUser(ctx.db);
  const row = (
    await ctx.db.execute(sql`INSERT INTO email_accounts (user_id, email_address, refresh_token_enc)
      VALUES (${u.id}, ${`${u.id}@example.com`}, ${refresh === null ? null : encryptToken(refresh)}) RETURNING id`)
  ).rows[0] as { id: string };
  return row.id;
}

describe("resolveProvider", () => {
  it("registers a factory for every provider kind", () => {
    expect(Object.keys(providerFactories).sort()).toEqual([...EMAIL_PROVIDER].sort());
  });

  it("resolves a connected imap mailbox with its stored capabilities", async () => {
    const u = await seedUser(ctx.db);
    const row = (
      await ctx.db.execute(
        sql`INSERT INTO email_accounts (user_id, email_address, provider, status, provider_base_url,
          provider_credentials_enc, provider_capabilities)
          VALUES (${u.id}, ${`${u.id}@imap.example.com`}, 'imap', 'connected', 'imap.example.com',
          ${encryptImapCredentials(imapCredentials)},
          '{"canTrash":true,"maxRecipients":null,"savesSentCopy":false,"idempotentSend":false}'::jsonb)
          RETURNING id`,
      )
    ).rows[0] as { id: string };

    const r = await resolveProvider(ctx.db, row.id, AbortSignal.timeout(8000));
    expect(r.ok && r.value.kind).toBe("imap");
    expect(r.ok ? r.value.capabilities.canTrash : null).toBe(true);
    expect(r.ok ? r.value.capabilities.savesSentCopy : null).toBe(false);
  });

  it("falls back to the static imap capabilities when none are stored", async () => {
    const u = await seedUser(ctx.db);
    const row = (
      await ctx.db.execute(
        sql`INSERT INTO email_accounts (user_id, email_address, provider, status, provider_base_url,
          provider_credentials_enc)
          VALUES (${u.id}, ${`${u.id}@imap.example.com`}, 'imap', 'connected', 'imap.example.com',
          ${encryptImapCredentials(imapCredentials)}) RETURNING id`,
      )
    ).rows[0] as { id: string };

    const r = await resolveProvider(ctx.db, row.id, AbortSignal.timeout(8000));
    expect(r.ok && r.value.kind).toBe("imap");
    expect(r.ok ? r.value.capabilities.canTrash : null).toBe(false);
  });

  it("rejects a disconnected imap mailbox with E_IMAP_009", async () => {
    const u = await seedUser(ctx.db);
    const row = (
      await ctx.db.execute(
        sql`INSERT INTO email_accounts (user_id, email_address, provider, status)
          VALUES (${u.id}, ${`${u.id}@imap.example.com`}, 'imap', 'disconnected') RETURNING id`,
      )
    ).rows[0] as { id: string };

    const r = await resolveProvider(ctx.db, row.id, AbortSignal.timeout(8000));
    expect(r.ok ? null : r.error.id).toBe("E_IMAP_009");
  });

  it("returns a Gmail provider after refreshing the token", async () => {
    const http = vi.fn(() =>
      Promise.resolve(Response.json({ access_token: "tok", expires_in: 3600 })),
    );
    vi.stubGlobal("fetch", http);
    const accountId = await gmailAccount("refresh");

    const r = await resolveProvider(ctx.db, accountId, AbortSignal.timeout(8000));
    expect(r.ok && r.value.kind).toBe("gmail");
    expect(http).toHaveBeenCalledTimes(1);
  });

  it("returns E_GMAIL_002 for a Gmail account without a refresh token", async () => {
    const accountId = await gmailAccount(null);
    const r = await resolveProvider(ctx.db, accountId, AbortSignal.timeout(8000));
    expect(r.ok ? null : r.error.id).toBe("E_GMAIL_002");
  });

  it("returns an agentic provider from the stored credentials without any request", async () => {
    const http = vi.fn();
    vi.stubGlobal("fetch", http);
    const signal = AbortSignal.timeout(8000);
    const accountId = await seedAgenticMailbox(
      ctx.db,
      { address: "media@example.com", baseUrl: "https://inbox.example", memberIds: [] },
      signal,
    );

    const r = await resolveProvider(ctx.db, accountId, signal);
    expect(r.ok && r.value.kind).toBe("agentic_inbox");
    expect(http).not.toHaveBeenCalled();
  });

  it("returns E_AINBOX_001 for a disconnected agentic mailbox", async () => {
    const signal = AbortSignal.timeout(8000);
    const accountId = await seedAgenticMailbox(
      ctx.db,
      { address: "gone@example.com", baseUrl: "https://inbox.example", memberIds: [] },
      signal,
    );
    await ctx.db.execute(sql`UPDATE email_accounts
      SET status='disconnected', provider_credentials_enc=NULL WHERE id=${accountId}`);

    const r = await resolveProvider(ctx.db, accountId, signal);
    expect(r.ok ? null : r.error.id).toBe("E_AINBOX_001");
  });

  it("returns E_AINBOX_001 when the stored credentials do not parse", async () => {
    const signal = AbortSignal.timeout(8000);
    const accountId = await seedAgenticMailbox(
      ctx.db,
      { address: "bad@example.com", baseUrl: "https://inbox.example", memberIds: [] },
      signal,
    );
    await ctx.db.execute(sql`UPDATE email_accounts
      SET provider_credentials_enc=${encryptToken('{"clientId":1}')} WHERE id=${accountId}`);

    const r = await resolveProvider(ctx.db, accountId, signal);
    expect(r.ok ? null : r.error.id).toBe("E_AINBOX_001");
  });
});
