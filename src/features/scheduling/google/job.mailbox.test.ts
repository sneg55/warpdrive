import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { encryptToken } from "@/features/email/crypto";
import { makeTestDb, type TestDb } from "@/test/db";
import { signal, typeId } from "../linkFixtures.test-helpers";
import { resolveCalendarVia } from "./access";
import { handleGoogleJob } from "./job";
import { syncMeeting } from "./syncFixtures.test-helpers";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("handleGoogleJob when Google itself answers 403", () => {
  it("fails the booking and leaves the mailbox connected", async () => {
    const m = await syncMeeting(h.db, meeting, { videoMode: "none" });
    await h.db.execute(sql`UPDATE email_accounts SET refresh_token_enc = ${encryptToken("r")}
      WHERE user_id = ${m.host.id}`);
    vi.stubGlobal("fetch", (url: string) =>
      Promise.resolve(
        url.startsWith("https://oauth2.")
          ? Response.json({ access_token: "a", expires_in: 3600 })
          : Response.json({ error: { errors: [{ reason: "forbidden" }] } }, { status: 403 }),
      ),
    );
    const deps = { ...m.deps, resolveCalendar: resolveCalendarVia(h.db) };
    const job = { bookingId: m.id, revision: 0, finalAttempt: false };

    await handleGoogleJob(h.db, deps, job, signal);

    expect((await m.now()).booking.googleErrorId).toBe("E_SCHED_011");
    const mailbox = await h.db.execute(
      sql`SELECT status FROM email_accounts WHERE user_id = ${m.host.id}`,
    );
    expect(mailbox.rows).toEqual([{ status: "connected" }]);
  });
});
