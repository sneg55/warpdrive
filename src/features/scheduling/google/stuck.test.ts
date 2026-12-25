import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GOOGLE_STUCK_AFTER_SECONDS } from "@/constants/scheduling";
import { makeTestDb, type TestDb } from "@/test/db";
import { startBoss } from "../bookingFixtures.test-helpers";
import { bookingForActivity } from "../bookingForActivity";
import { countUnsentInvites } from "../calendarReads";
import { actorFor, signal, typeId } from "../linkFixtures.test-helpers";
import { jobCount } from "../manageFixtures.test-helpers";
import { resendInvite } from "../resendInvite";
import { queueGoogleChange } from "./enqueue";
import { handleGoogleJob, requeueUnsent } from "./job";
import { syncMeeting } from "./syncFixtures.test-helpers";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await queue.stop();
  await h.close();
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

async function pendingFor(seconds: number) {
  const m = await syncMeeting(h.db, meeting, { videoMode: "none" });
  await h.db.execute(sql`
    UPDATE scheduling_bookings SET updated_at = now() - make_interval(secs => ${seconds})
    WHERE id = ${m.id}`);
  const actor = actorFor(m.host.id, []);
  return {
    ...m,
    actor,
    shown: () => bookingForActivity(h.db, actor, m.activity.id, signal),
    counted: async () => (await countUnsentInvites(h.db, m.host.id, signal)).count,
    sendAgain: () => resendInvite(h.db, actor, m.activity.id, signal),
  };
}

const LONG_AGO = GOOGLE_STUCK_AFTER_SECONDS + 60;
const STILL_RETRYING = GOOGLE_STUCK_AFTER_SECONDS - 60;

it("waits longer than every retry pg-boss can make, each running out of time", async () => {
  const m = await pendingFor(0);
  await queueGoogleChange(h.db, m.id, signal);
  const [job] = await queue.queued(m.id);
  const { retryLimit = 0, retryDelay = 0, retryDelayMax = 0 } = job ?? {};
  let longest = 0;
  for (let retry = 1; retry <= retryLimit; retry++) {
    longest += Math.min(retryDelayMax ?? 0, retryDelay * 2 ** retry);
  }
  expect(longest).toBeGreaterThan(3_000);
  expect(GOOGLE_STUCK_AFTER_SECONDS).toBeGreaterThan(longest + 1_800);
});

describe("a booking left pending when its last attempt died", () => {
  it("counts as not sent and can be sent again from the activity", async () => {
    const m = await pendingFor(LONG_AGO);
    const jobs = await jobCount(h.db, m.id);
    expect(await m.shown()).toMatchObject({ invite: "not_sent", reason: null, canResend: true });
    expect(await m.counted()).toBe(1);

    expect(await m.sendAgain()).toEqual({ ok: true, value: { queued: true } });

    expect(await jobCount(h.db, m.id)).toBe(jobs + 1);
    expect(await m.shown()).toMatchObject({ invite: "sending" });
    expect(await m.counted()).toBe(0);
  });

  it("can be sent again from the banner", async () => {
    const m = await pendingFor(LONG_AGO);

    expect(await requeueUnsent(h.db, m.host.id, signal)).toEqual({ queued: 1, failed: 0 });

    expect(await m.counted()).toBe(0);
  });

  it("sends one invite when the old job was only slow", async () => {
    const m = await pendingFor(LONG_AGO);
    const slow = { bookingId: m.id, revision: await m.revision(), finalAttempt: true };
    await m.sendAgain();
    const again = { ...slow, revision: await m.revision() };

    await handleGoogleJob(h.db, m.deps, slow, signal);
    await handleGoogleJob(h.db, m.deps, again, signal);

    expect(m.calendar.sends).toEqual(["insert"]);
    expect((await m.now()).booking.googleStatus).toBe("synced");
  });
});

it("leaves a booking alone while its retries can still be running", async () => {
  const m = await pendingFor(STILL_RETRYING);

  expect(await m.shown()).toMatchObject({ invite: "sending" });
  expect(await m.counted()).toBe(0);
  expect(await m.sendAgain()).toEqual({ ok: true, value: { queued: false } });
});
