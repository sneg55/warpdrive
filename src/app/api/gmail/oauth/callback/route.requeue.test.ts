import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { CALENDAR_CONNECT_STATE_PREFIX, CALENDAR_SCOPES } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { schedulingBookings } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { GMAIL_SCOPES } from "@/features/email/oauth";
import { seedLink } from "@/features/scheduling/bookingFixtures.test-helpers";
import type * as GoogleJob from "@/features/scheduling/google/job";
import { inDays, insertBooking, typeId } from "@/features/scheduling/linkFixtures.test-helpers";
import { ok } from "@/types/result";

const harness = vi.hoisted(() => ({
  db: null as Db | null,
  userId: "",
  scopes: [] as string[],
  fail: false,
  order: [] as string[],
  duringMailSync: () => {},
}));

const STATE = `${CALENDAR_CONNECT_STATE_PREFIX}abc`;

vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: STATE }), delete: () => undefined }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () =>
    Promise.resolve({
      session: { userId: harness.userId, sessionId: "00000000-0000-4000-8000-000000000001" },
      db: harness.db,
    }),
}));
vi.mock("@/features/email/gmailOAuthHttp", () => ({
  gmailOAuthDeps: {
    exchangeCode: () =>
      Promise.resolve(ok({ accessToken: "access", refreshToken: "new", scopes: harness.scopes })),
    fetchIdentity: () =>
      Promise.resolve(ok({ email: "rep@example.com", emailVerified: true, hd: "example.com" })),
  },
}));
vi.mock("@/features/email/syncScheduling", () => ({
  enqueueInitialSync: () => {
    harness.order.push("mail sync");
    harness.duringMailSync();
    return Promise.resolve();
  },
}));
vi.mock("@/features/scheduling/google/job", async (importOriginal) => {
  const actual = await importOriginal<typeof GoogleJob>();
  return {
    requeueUnsent: (...args: Parameters<typeof actual.requeueUnsent>) => {
      harness.order.push("invites");
      return harness.fail
        ? Promise.reject(new Error("params: rep"))
        : actual.requeueUnsent(...args);
    },
  };
});

import { NextRequest } from "next/server";
import { GET } from "./route";

async function seed(db: Db) {
  const user = await seedUser(db, { email: "rep@example.com" });
  harness.db = db;
  harness.userId = user.id;
  await db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, refresh_token_enc, scopes, status)
    VALUES (${user.id}, 'rep@example.com', '\\x01'::bytea, ${JSON.stringify(GMAIL_SCOPES)}::jsonb, 'connected')`);
  const type = await typeId(db);
  const { link } = await seedLink(db, { ownerId: user.id, activityTypeId: type });
  await insertBooking(db, {
    linkId: link.id,
    hostId: user.id,
    typeId: type,
    dueAt: new Date(inDays(3)),
    googleStatus: "failed",
  });
}

async function connect(db: Db, scopes: readonly string[]) {
  harness.scopes = [...scopes];
  const url = `https://crm.example.com/api/gmail/oauth/callback?code=c&state=${STATE}`;
  const res = await GET(new NextRequest(url));
  const [booking] = await db.select().from(schedulingBookings);
  return { location: res.headers.get("location"), status: booking?.googleStatus };
}

describe("GET /api/gmail/oauth/callback and unsent bookings", () => {
  it("queues them again once the calendar is connected", async () => {
    await withTestDb(async (db) => {
      await seed(db);
      harness.order.length = 0;

      const out = await connect(db, [...GMAIL_SCOPES, ...CALENDAR_SCOPES]);

      expect(out.status).toBe("pending");
      expect(out.location).toContain("connect=ok");
      expect(harness.order).toEqual(["mail sync", "invites"]);
    });
  });

  it("queues them even when the callback's own time has run out", async () => {
    await withTestDb(async (db) => {
      await seed(db);
      const callbackLimit = new AbortController();
      const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(callbackLimit.signal);
      harness.duringMailSync = () => callbackLimit.abort();
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

      const out = await connect(db, [...GMAIL_SCOPES, ...CALENDAR_SCOPES]);

      expect(out.status).toBe("pending");
      expect(out.location).toContain("connect=sync_not_queued");
      harness.duringMailSync = () => {};
      timeout.mockRestore();
      log.mockRestore();
    });
  });

  it("leaves them alone when a calendar scope was not granted", async () => {
    await withTestDb(async (db) => {
      await seed(db);

      const out = await connect(db, GMAIL_SCOPES);

      expect(out.status).toBe("failed");
    });
  });

  it("redirects as normal when queuing them again fails", async () => {
    await withTestDb(async (db) => {
      await seed(db);
      harness.fail = true;
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

      const out = await connect(db, [...GMAIL_SCOPES, ...CALENDAR_SCOPES]);

      expect(out.location).toContain("connect=ok");
      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).not.toContain("params");
      harness.fail = false;
      log.mockRestore();
    });
  });
});
