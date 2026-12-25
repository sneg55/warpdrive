import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { CALENDAR_CONNECT_STATE_PREFIX, CALENDAR_SCOPES } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { ok } from "@/types/result";

const harness = vi.hoisted(() => ({
  db: null as unknown,
  userId: "",
  cookieSet: vi.fn<(name: string, value: string, options: object) => void>(),
}));

vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ set: harness.cookieSet }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ session: { userId: harness.userId }, db: harness.db }),
}));
vi.mock("@/db/client", () => ({ db: {} }));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve(ok(true)),
  runWithActor: vi.fn(),
}));

import { connectGmailStart } from "./actions";
import { buildAuthUrl, exchangeAndBind, GMAIL_SCOPES } from "./oauth";

beforeEach(() => harness.cookieSet.mockReset());

const requestedScopes = (url: string): string[] =>
  new URL(url).searchParams.get("scope")?.split(" ") ?? [];

async function seedMailbox(
  db: Db,
  args: { scopes: readonly string[]; status: "connected" | "disconnected" },
): Promise<string> {
  const user = await seedUser(db, { email: "rep@example.com" });
  await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, refresh_token_enc, scopes, status)
    VALUES (${user.id}, 'rep@example.com', '\\x01'::bytea, ${JSON.stringify(args.scopes)}::jsonb, ${args.status})`);
  harness.db = db;
  harness.userId = user.id;
  return user.id;
}

async function storedMailbox(db: Db): Promise<{ token: string; scopes: string[] } | undefined> {
  const res = await db.execute(
    sql`SELECT encode(refresh_token_enc, 'hex') AS token, scopes FROM email_accounts`,
  );
  return res.rows[0] as { token: string; scopes: string[] } | undefined;
}

describe("calendar consent scopes", () => {
  it("asks for calendar together with Gmail when requested", () => {
    const scopes = requestedScopes(buildAuthUrl({ userId: "u1", state: "s", calendar: true }));
    expect(scopes).toEqual(expect.arrayContaining([...GMAIL_SCOPES, ...CALENDAR_SCOPES]));
  });

  it("does not ask for calendar otherwise", () => {
    const scopes = requestedScopes(buildAuthUrl({ userId: "u1", state: "s" }));
    for (const scope of CALENDAR_SCOPES) expect(scopes).not.toContain(scope);
  });
});

describe("connectGmailStart for an existing mailbox", () => {
  for (const status of ["connected", "disconnected"] as const) {
    it(`asks for calendar again when a ${status} mailbox already had it`, async () => {
      await withTestDb(async (db) => {
        await seedMailbox(db, { scopes: [...GMAIL_SCOPES, ...CALENDAR_SCOPES], status });

        const result = await connectGmailStart("csrf-token");

        if (!result.ok) throw new Error(result.error.id);
        expect(requestedScopes(result.value.url)).toEqual(
          expect.arrayContaining([...CALENDAR_SCOPES]),
        );
        const state = new URL(result.value.url).searchParams.get("state");
        expect(state?.startsWith(CALENDAR_CONNECT_STATE_PREFIX)).toBe(false);
        expect(harness.cookieSet.mock.calls[0]?.[1]).toBe(state);
      });
    });
  }

  it("does not ask for calendar when the mailbox only had one of the two", async () => {
    await withTestDb(async (db) => {
      await seedMailbox(db, {
        scopes: [...GMAIL_SCOPES, CALENDAR_SCOPES[0]],
        status: "connected",
      });

      const result = await connectGmailStart("csrf-token");

      if (!result.ok) throw new Error(result.error.id);
      for (const scope of CALENDAR_SCOPES)
        expect(requestedScopes(result.value.url)).not.toContain(scope);
    });
  });
});

describe("exchangeAndBind with requireGmailScopes", () => {
  for (const missing of GMAIL_SCOPES) {
    it(`writes nothing when ${missing} was not granted`, async () => {
      await withTestDb(async (db) => {
        const userId = await seedMailbox(db, { scopes: GMAIL_SCOPES, status: "connected" });
        const before = await storedMailbox(db);

        const result = await exchangeAndBind({
          signal: new AbortController().signal,
          db,
          code: "c",
          sessionUserId: userId,
          sessionEmail: "rep@example.com",
          requireGmailScopes: true,
          deps: {
            exchangeCode: () =>
              Promise.resolve(
                ok({
                  accessToken: "a",
                  refreshToken: "new",
                  scopes: [...GMAIL_SCOPES.filter((s) => s !== missing), ...CALENDAR_SCOPES],
                }),
              ),
            fetchIdentity: () =>
              Promise.resolve(
                ok({ email: "rep@example.com", emailVerified: true, hd: "example.com" }),
              ),
          },
        });

        expect(result.ok ? null : result.error.id).toBe(ERROR_IDS.SCHED_GMAIL_SCOPES_MISSING);
        expect(await storedMailbox(db)).toEqual(before);
      });
    });
  }
});
