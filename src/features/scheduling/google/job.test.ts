import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { startBoss } from "../bookingFixtures.test-helpers";
import { signal, typeId } from "../linkFixtures.test-helpers";
import { jobCount } from "../manageFixtures.test-helpers";
import { queueGoogleChange } from "./enqueue";
import { handleGoogleJob, isRetryable } from "./job";
import {
  calendarError,
  cancel,
  failing,
  moveMeeting,
  notificationsOf,
  syncMeeting,
  unavailable,
} from "./syncFixtures.test-helpers";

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

const made = () => syncMeeting(h.db, meeting, { videoMode: "none" });
type Made = Awaited<ReturnType<typeof made>>;

async function run(m: Made, deps: Made["deps"], finalAttempt = false, on: AbortSignal = signal) {
  const job = { bookingId: m.id, revision: await m.revision(), finalAttempt };
  return handleGoogleJob(h.db, deps, job, on);
}

describe("isRetryable", () => {
  it("retries only an unavailable calendar", () => {
    const retried = Object.values(ERROR_IDS).filter((id) => isRetryable(calendarError(id)));

    expect(retried).toEqual([ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE]);
  });
});

describe("handleGoogleJob", () => {
  it("throws a retryable error and leaves the booking pending", async () => {
    const m = await made();
    m.calendar.failNext("get", unavailable());

    await expect(run(m, m.deps)).rejects.toMatchObject({ id: "E_SCHED_013" });

    expect((await m.now()).booking.googleStatus).toBe("pending");
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
  });

  it("records the final attempt as failed and notifies once", async () => {
    const m = await made();
    const down = failing(m.deps, ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE);

    await run(m, down, true);
    await run(m, down, true);

    expect((await m.now()).booking).toMatchObject({
      googleStatus: "failed",
      googleErrorId: "E_SCHED_013",
    });
    const sent = await notificationsOf(h.db, m.host.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "meeting_invite_failed",
      payload: { event: "invite_failed", activityId: m.activity.id, meetingName: "Intro call" },
    });
  });

  it.each([
    ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED,
    ERROR_IDS.SCHED_CALENDAR_DENIED,
    ERROR_IDS.SCHED_CALENDAR_API_DISABLED,
    ERROR_IDS.GMAIL_GRANT_REVOKED,
  ])("fails %s on the first attempt", async (id) => {
    const m = await made();

    await run(m, failing(m.deps, id));

    expect((await m.now()).booking).toMatchObject({ googleStatus: "failed", googleErrorId: id });
    expect(await notificationsOf(h.db, m.host.id)).toHaveLength(1);
  });

  it("sets synced and clears the error on a later success", async () => {
    const m = await made();
    await run(m, failing(m.deps, ERROR_IDS.SCHED_CALENDAR_DENIED));

    await run(m, m.deps);

    expect((await m.now()).booking).toMatchObject({ googleStatus: "synced", googleErrorId: null });
  });

  it("keeps a cancelled booking's failed removal to one notification", async () => {
    const m = await made();
    await run(m, m.deps);
    await cancel(h.db, m.id);
    const down = failing(m.deps, ERROR_IDS.SCHED_CALENDAR_DENIED);

    await run(m, down);
    await run(m, down);

    expect((await m.now()).booking.googleStatus).toBe("failed");
    const sent = await notificationsOf(h.db, m.host.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "meeting_invite_failed",
      payload: { event: "removal_failed" },
    });
  });

  it("records an event that vanishes under the final patch as unavailable", async () => {
    const m = await made();
    await run(m, m.deps);
    await moveMeeting(h.db, m.activity.id, "2030-01-08T11:00:00.000Z");
    await queueGoogleChange(h.db, m.id, signal);
    m.calendar.failNext("patch", calendarError(ERROR_IDS.SCHED_EVENT_GONE));

    await run(m, m.deps, true);

    expect((await m.now()).booking).toMatchObject({
      googleStatus: "failed",
      googleErrorId: "E_SCHED_013",
    });
  });

  it("leaves a synced booking alone when the same job fails afterwards", async () => {
    const m = await made();
    await run(m, m.deps);

    await run(m, failing(m.deps, ERROR_IDS.SCHED_CALENDAR_DENIED), true);

    expect((await m.now()).booking).toMatchObject({ googleStatus: "synced", googleErrorId: null });
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
  });

  it("queues nothing by itself", async () => {
    const m = await made();
    const jobs = await jobCount(h.db, m.id);

    await run(m, failing(m.deps, ERROR_IDS.SCHED_CALENDAR_DENIED));

    expect(await jobCount(h.db, m.id)).toBe(jobs);
  });

  it("retries an unexpected throw without carrying its message, then records it", async () => {
    const m = await made();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const crashing = {
      ...m.deps,
      resolveCalendar: () => Promise.reject(new Error("params: jane@example.com")),
    };

    const thrown = await run(m, crashing).catch((e: unknown) => e);
    await run(m, crashing, true);

    expect(thrown).toBeInstanceOf(AppError);
    expect(thrown).toMatchObject({ id: "E_SCHED_013", context: { bookingId: m.id } });
    expect(JSON.stringify([thrown, String(thrown), logged.mock.calls])).not.toContain("jane@");
    expect((await m.now()).booking).toMatchObject({
      googleStatus: "failed",
      googleErrorId: "E_SCHED_013",
    });
    logged.mockRestore();
  });

  it("rethrows an abort before the last attempt and records it on the last", async () => {
    const m = await made();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const timedOut = AbortSignal.abort(new DOMException("too slow", "TimeoutError"));

    await expect(run(m, m.deps, false, timedOut)).rejects.toMatchObject({ name: "TimeoutError" });
    await run(m, m.deps, true, timedOut);

    expect((await m.now()).booking.googleStatus).toBe("failed");
    expect(await notificationsOf(h.db, m.host.id)).toHaveLength(1);
    logged.mockRestore();
  });
});
