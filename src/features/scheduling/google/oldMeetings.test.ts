import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deleteActivity } from "@/features/activities/activityDelete";
import { updateActivity } from "@/features/activities/activityUpdate";
import { meetingText } from "@/features/notifications/meeting";
import { makeTestDb, type TestDb } from "@/test/db";
import { at } from "../bookingFixtures.test-helpers";
import { actorFor, signal, typeId } from "../linkFixtures.test-helpers";
import { createGoogleCalendarClient } from "./client";
import { event, reply } from "./clientTestStubs";
import { handleGoogleJob } from "./job";
import { failing, notificationsOf, syncMeeting, withClient } from "./syncFixtures.test-helpers";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

async function heldMeeting() {
  const m = await syncMeeting(h.db, meeting, { videoMode: "none" });
  await m.reconcile();
  m.calendar.sends.length = 0;
  const actor = actorFor(m.host.id, ["activity.delete_any"]);
  const nextWeek = { ...m.deps, now: () => new Date(at("10:00", "15")) };
  return {
    ...m,
    nextWeek,
    lengthen: (durationMinutes: number) =>
      updateActivity(h.db, actor, { id: m.activity.id, durationMinutes }, signal),
    remove: () => deleteActivity(h.db, actor, m.activity.id, signal),
    run: async (deps: typeof nextWeek) => {
      const job = { bookingId: m.id, revision: await m.revision(), finalAttempt: true };
      await handleGoogleJob(h.db, deps, job, signal);
    },
    told: () => notificationsOf(h.db, m.host.id),
  };
}

describe("a meeting already held, while its calendar cannot be read", () => {
  it("asks the host once to look, and does not say the invite was not sent", async () => {
    const m = await heldMeeting();
    const down = failing(m.nextWeek, ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED);

    for (const change of [() => m.lengthen(45), () => m.lengthen(60), m.remove]) {
      expect(await change()).toMatchObject({ ok: true });
      await m.run(down);
    }

    const told = await m.told();
    expect(told.map((n) => meetingText(n.payload))).toEqual([
      "Google Calendar could not be checked for Intro call. If the event still needs changing, change it there.",
    ]);
  });

  it("asks about each meeting on its own", async () => {
    for (const m of [await heldMeeting(), await heldMeeting()]) {
      await m.lengthen(45);
      await m.run(failing(m.nextWeek, ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED));
      expect(await m.told()).toHaveLength(1);
    }
  });
});

describe("a meeting already held whose event was made all-day in Google", () => {
  async function deleteWith(lastDayAfter: string) {
    const m = await heldMeeting();
    await m.remove();
    const google = reply(200, event({ end: { date: lastDayAfter } }));
    await m.run(withClient(m.nextWeek, createGoogleCalendarClient("token")));
    return google.mock.calls.map(([, init]) => init?.method);
  }

  it("is left alone once that day has passed in every zone", async () => {
    expect(await deleteWith("2030-01-09")).toEqual(["GET"]);
  });

  it("is removed while that day can still be going on somewhere", async () => {
    expect(await deleteWith("2030-01-15")).toEqual(["GET", "DELETE"]);
  });
});
