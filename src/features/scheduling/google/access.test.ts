import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { CALENDAR_SCOPES } from "@/constants/scheduling";
import { seedUser } from "@/db/testing/factories";
import { encryptToken } from "@/features/email/crypto";
import { makeTestDb, type TestDb } from "@/test/db";
import { resolveCalendarVia } from "./access";

const signal = new AbortController().signal;
const range = {
  start: new Date("2027-01-04T09:00:00.000Z"),
  end: new Date("2027-01-04T17:00:00.000Z"),
};
let h: TestDb;

beforeAll(async () => {
  h = await makeTestDb();
});
afterAll(async () => {
  await h.close();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function seedConnected(): Promise<string> {
  const user = await seedUser(h.db);
  await h.db.execute(sql`
    INSERT INTO email_accounts (user_id, email_address, refresh_token_enc, scopes, status)
    VALUES (${user.id}, ${user.email}, ${encryptToken("refresh-1")},
            ${JSON.stringify(CALENDAR_SCOPES)}::jsonb, 'connected')`);
  return user.id;
}

async function accountOf(userId: string) {
  const res = await h.db.execute(sql`SELECT * FROM email_accounts WHERE user_id = ${userId}`);
  return res.rows[0];
}

function google(token: [number, unknown], calendar: [number, unknown] = [200, {}]) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>((url) => {
    const [status, payload] = url.startsWith("https://oauth2.") ? token : calendar;
    return Promise.resolve(new Response(JSON.stringify(payload), { status }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const goodToken: [number, unknown] = [200, { access_token: "access-1", expires_in: 3600 }];

describe("resolveCalendarVia", () => {
  it("builds a client that uses the refreshed access token", async () => {
    const userId = await seedConnected();
    const fetchMock = google(goodToken, [200, { calendars: { primary: { busy: [] } } }]);
    const r = await resolveCalendarVia(h.db)(userId, signal);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(await r.value.freeBusy(range, signal)).toEqual({ ok: true, value: [] });
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer access-1",
    });
  });

  it("is not connected for a user without a mailbox, without calling Google", async () => {
    const user = await seedUser(h.db);
    const fetchMock = google(goodToken);
    const r = await resolveCalendarVia(h.db)(user.id, signal);
    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes a revoked grant through and disconnects, as mail does", async () => {
    const userId = await seedConnected();
    google([400, { error: "invalid_grant" }]);
    const r = await resolveCalendarVia(h.db)(userId, signal);
    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.GMAIL_GRANT_REVOKED } });
    expect(await accountOf(userId)).toMatchObject({ status: "disconnected" });
  });

  it("reports a failing token endpoint as calendar unavailable", async () => {
    const userId = await seedConnected();
    google([500, {}]);
    const r = await resolveCalendarVia(h.db)(userId, signal);
    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE } });
  });

  it("reports an unreachable token endpoint as calendar unavailable", async () => {
    const userId = await seedConnected();
    vi.stubGlobal("fetch", () => Promise.reject(new TypeError("fetch failed")));
    const r = await resolveCalendarVia(h.db)(userId, signal);
    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE } });
  });

  it("leaves the mailbox untouched when the calendar answers 403", async () => {
    const userId = await seedConnected();
    google(goodToken, [403, { error: { errors: [{ reason: "insufficientPermissions" }] } }]);
    const before = await accountOf(userId);
    const r = await resolveCalendarVia(h.db)(userId, signal);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const busy = await r.value.freeBusy(range, signal);
    expect(busy).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_DENIED } });
    expect(await accountOf(userId)).toEqual(before);
  });
});

describe("callers asking for one mailbox at the same time", () => {
  function heldTokenEndpoint() {
    const waiting: ((response: Response) => void)[] = [];
    const signals: (AbortSignal | null | undefined)[] = [];
    vi.stubGlobal("fetch", (_url: string, init?: RequestInit) => {
      signals.push(init?.signal);
      return new Promise<Response>((resolve, reject) => {
        waiting.push(resolve);
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason as Error));
      });
    });
    const answer = ([status, payload]: [number, unknown]) => {
      for (const resolve of waiting.splice(0)) {
        resolve(new Response(JSON.stringify(payload), { status }));
      }
    };
    const asked = (times: number) =>
      vi.waitFor(() => {
        expect(signals).toHaveLength(times);
      });
    return { answer, asked, signals };
  }

  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

  it("share one refresh, even through separate requests", async () => {
    const userId = await seedConnected();
    const { answer, asked, signals } = heldTokenEndpoint();
    const callers = Array.from({ length: 5 }, () => resolveCalendarVia(h.db)(userId, signal));
    await asked(1);
    await settle();
    answer(goodToken);

    const clients = await Promise.all(callers);

    expect(clients.map((client) => client.ok)).toEqual([true, true, true, true, true]);
    expect(signals).toHaveLength(1);
  });

  it("keep their own refresh for another mailbox", async () => {
    const people = [await seedConnected(), await seedConnected()];
    const { answer, asked } = heldTokenEndpoint();
    const callers = people.map((userId) => resolveCalendarVia(h.db)(userId, signal));
    await asked(2);
    answer(goodToken);

    expect((await Promise.all(callers)).every((client) => client.ok)).toBe(true);
  });

  it("are not failed by one of them giving up, not even the one who started it", async () => {
    const userId = await seedConnected();
    const { answer, asked } = heldTokenEndpoint();
    const first = new AbortController();
    const leaving = resolveCalendarVia(h.db)(userId, first.signal);
    await asked(1);
    const staying = resolveCalendarVia(h.db)(userId, signal);
    await settle();

    first.abort();
    await expect(leaving).rejects.toMatchObject({ name: "AbortError" });
    answer(goodToken);

    expect(await staying).toMatchObject({ ok: true });
  });

  it("stop the refresh once nobody waits for it", async () => {
    const userId = await seedConnected();
    const { answer, asked, signals } = heldTokenEndpoint();
    const only = new AbortController();
    const leaving = resolveCalendarVia(h.db)(userId, only.signal);
    await asked(1);

    only.abort();
    await expect(leaving).rejects.toMatchObject({ name: "AbortError" });
    expect(signals[0]?.aborted).toBe(true);

    const next = resolveCalendarVia(h.db)(userId, signal);
    await asked(2);
    answer(goodToken);
    expect(await next).toMatchObject({ ok: true });
  });

  it("ask again after a refresh that failed", async () => {
    const userId = await seedConnected();
    google([500, {}]);
    const failed = { ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE } };
    expect(await resolveCalendarVia(h.db)(userId, signal)).toMatchObject(failed);

    google(goodToken);
    expect(await resolveCalendarVia(h.db)(userId, signal)).toMatchObject({ ok: true });
  });
});
