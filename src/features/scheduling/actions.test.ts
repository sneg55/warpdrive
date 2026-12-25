import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { CALENDAR_CONNECT_STATE_PREFIX, CALENDAR_SCOPES } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { GMAIL_SCOPES } from "@/features/email/oauth";

const harness = vi.hoisted(() => ({
  db: null as unknown,
  userId: null as string | null,
  csrfOk: true,
  cookieSet: vi.fn<(name: string, value: string, options: object) => void>(),
}));

vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ set: harness.cookieSet }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () =>
    Promise.resolve({
      actor: harness.userId === null ? null : { id: harness.userId },
      db: harness.db,
    }),
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: harness.csrfOk }),
}));

import { connectCalendarStartAction } from "./actions";

beforeEach(() => {
  harness.cookieSet.mockReset();
  harness.csrfOk = true;
});

async function signIn(db: Db): Promise<string> {
  const user = await seedUser(db, { email: "rep@example.com" });
  harness.db = db;
  harness.userId = user.id;
  return user.id;
}

describe("connectCalendarStartAction", () => {
  it("refuses when no Gmail mailbox is connected, without starting a consent", async () => {
    await withTestDb(async (db) => {
      await signIn(db);

      const result = await connectCalendarStartAction("t");

      expect(result).toEqual({ ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED } });
      expect(harness.cookieSet).not.toHaveBeenCalled();
    });
  });

  it("starts a consent for Gmail and calendar with a calendar state", async () => {
    await withTestDb(async (db) => {
      const userId = await signIn(db);
      await db.execute(sql`INSERT INTO email_accounts (user_id, email_address)
        VALUES (${userId}, 'rep@example.com')`);

      const result = await connectCalendarStartAction("t");

      if (!result.ok) throw new Error(result.error.id);
      const params = new URL(result.value.url).searchParams;
      expect(params.get("scope")?.split(" ")).toEqual(
        expect.arrayContaining([...GMAIL_SCOPES, ...CALENDAR_SCOPES]),
      );
      const state = params.get("state") ?? "";
      expect(state.startsWith(CALENDAR_CONNECT_STATE_PREFIX)).toBe(true);
      expect(state.length).toBeGreaterThan(CALENDAR_CONNECT_STATE_PREFIX.length);
      expect(harness.cookieSet.mock.calls[0]?.[1]).toBe(state);
    });
  });

  it("says Google is not configured without starting a consent", async () => {
    harness.userId = "00000000-0000-4000-8000-000000000001";
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_ID", "");
    vi.stubEnv("GOOGLE_OAUTH_CLIENT_SECRET", "");
    vi.stubEnv("GOOGLE_WORKSPACE_DOMAIN", "");
    vi.resetModules();
    const fresh = await import("./actions");

    const result = await fresh.connectCalendarStartAction("t");
    vi.unstubAllEnvs();

    expect(result).toEqual({ ok: false, error: { id: ERROR_IDS.GMAIL_NOT_CONFIGURED } });
    expect(harness.cookieSet).not.toHaveBeenCalled();
  });

  it("rejects a failed CSRF check", async () => {
    harness.csrfOk = false;

    expect(await connectCalendarStartAction(null)).toEqual({
      ok: false,
      error: { id: ERROR_IDS.AUTH_CSRF },
    });
    expect(harness.cookieSet).not.toHaveBeenCalled();
  });

  it("rejects a signed-out caller", async () => {
    harness.userId = null;

    expect(await connectCalendarStartAction("t")).toEqual({
      ok: false,
      error: { id: ERROR_IDS.AUTH_SESSION_DEAD },
    });
    expect(harness.cookieSet).not.toHaveBeenCalled();
  });
});
