import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { makeTestDb, type TestDb } from "@/test/db";
import { err } from "@/types/result";
import { at, startBoss } from "../bookingFixtures.test-helpers";
import { signal, typeId } from "../linkFixtures.test-helpers";
import type { SchedulingDeps } from "../offered";
import type { CalendarClient } from "./client";
import { queueGoogleChange } from "./enqueue";
import { handleGoogleJob } from "./job";
import {
  calendarError,
  failing,
  moveMeeting,
  notificationsOf,
  syncMeeting,
  withClient,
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

async function made(videoMode: "none" | "google_meet" = "none") {
  const m = await syncMeeting(h.db, meeting, { videoMode });
  const run = (revision: number, deps: SchedulingDeps = m.deps, finalAttempt = false) =>
    handleGoogleJob(h.db, deps, { bookingId: m.id, revision, finalAttempt }, signal);
  const change = async (start: string) => {
    await moveMeeting(h.db, m.activity.id, start);
    await queueGoogleChange(h.db, m.id, signal);
  };
  return { ...m, run, change };
}

function savingAChangeDuringInsert(
  m: Awaited<ReturnType<typeof made>>,
  answer: CalendarClient["insert"] = (id, body, on) => m.calendar.insert(id, body, on),
): SchedulingDeps {
  return withClient(m.deps, {
    ...m.calendar,
    insert: async (id, body, on) => {
      await m.change(at("11:00"));
      return answer(id, body, on);
    },
  });
}

describe("revision", () => {
  it("counts each queued change and hands the job the new number", async () => {
    const m = await made();

    await m.change(at("11:00"));
    await m.change(at("12:00"));

    expect((await m.now()).booking.googleRevision).toBe(2);
    const jobs = await queue.queued(m.id);
    const payloads = jobs
      .map((job) => job.data)
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    expect(payloads).toEqual([0, 1, 2].map((revision) => ({ bookingId: m.id, revision })));
  });
});

describe("a superseded job", () => {
  it("makes no call and changes nothing", async () => {
    const m = await made();
    await m.change(at("11:00"));

    await m.run(0);

    expect(m.calendar.calls).toEqual([]);
    expect((await m.now()).booking.googleStatus).toBe("pending");
  });

  it("changes nothing on its final attempt after a newer one synced", async () => {
    const m = await made();
    await m.change(at("11:00"));
    await m.run(1);

    await m.run(0, failing(m.deps, ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE), true);

    expect((await m.now()).booking).toMatchObject({ googleStatus: "synced", googleErrorId: null });
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
  });
});

describe("a change saved while a run is between load and finish", () => {
  it("leaves the booking pending, and the queued job finishes it", async () => {
    const m = await made();

    await m.run(0, savingAChangeDuringInsert(m));
    const between = (await m.now()).booking.googleStatus;
    await m.run(1);

    expect(between).toBe("pending");
    expect((await m.now()).booking.googleStatus).toBe("synced");
    expect(m.calendar.events.get(m.eventId)?.start).toEqual(new Date(at("11:00")));
  });

  it("is not reported as not sent by the older run's last failure", async () => {
    const m = await made();
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const denied = () => Promise.resolve(err(calendarError(ERROR_IDS.SCHED_CALENDAR_DENIED)));

    await m.run(0, savingAChangeDuringInsert(m, denied), true);

    expect((await m.now()).booking).toMatchObject({ googleStatus: "pending", googleErrorId: null });
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
    logged.mockRestore();
  });

  it.each(["ready", "refused"])("leaves a %s conference to the newer job", async (how) => {
    const m = await made("google_meet");
    if (how === "refused") m.calendar.refuseConference("status");

    await m.run(0, savingAChangeDuringInsert(m));

    const { booking, activity } = await m.now();
    expect(booking).toMatchObject({
      googleStatus: "pending",
      googleErrorId: null,
      googleMeetUrl: null,
    });
    expect(activity.videoCallUrl).toBeNull();
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
  });
});
