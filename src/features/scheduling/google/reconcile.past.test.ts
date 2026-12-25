import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deleteActivity } from "@/features/activities/activityDelete";
import { updateActivity } from "@/features/activities/activityUpdate";
import { makeTestDb, type TestDb } from "@/test/db";
import { err } from "@/types/result";
import { at } from "../bookingFixtures.test-helpers";
import { actorFor, signal, typeId } from "../linkFixtures.test-helpers";
import type { EventBody } from "./client";
import { handleGoogleJob } from "./job";
import {
  calendarError,
  cancel,
  failing,
  notificationsOf,
  syncMeeting,
  unavailable,
  withClient,
} from "./syncFixtures.test-helpers";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});

const LAST_WEEK = at("10:00", "02");
const LAST_WEEK_END = at("10:30", "02");

async function sentMeeting(videoMode: "none" | "google_meet" = "none") {
  const m = await syncMeeting(h.db, meeting, { videoMode });
  const actor = actorFor(m.host.id, ["activity.create", "activity.delete_any"]);
  const move = async (dueAt: string) => {
    const moved = await updateActivity(h.db, actor, { id: m.activity.id, dueAt }, signal);
    expect(moved).toMatchObject({ ok: true });
  };
  const remove = async () => {
    const removed = await deleteActivity(h.db, actor, m.activity.id, signal);
    expect(removed).toMatchObject({ ok: true });
  };
  expect(await m.reconcile()).toMatchObject({ ok: true });
  m.calendar.calls.length = 0;
  m.calendar.sends.length = 0;
  return { ...m, move, remove };
}

type Unsent = Awaited<ReturnType<typeof syncMeeting>>;

async function runAfterTheEnd(m: Unsent, finalAttempt = false, using = m.deps) {
  const deps = { ...using, now: () => new Date(at("10:30")) };
  const job = { bookingId: m.id, revision: await m.revision(), finalAttempt };
  return handleGoogleJob(h.db, deps, job, signal);
}

describe("a sent meeting whose activity is moved into the past", () => {
  it("moves the event with it, and touches nothing more when it is then deleted", async () => {
    const m = await sentMeeting();

    await m.move(LAST_WEEK);
    expect(await m.reconcile()).toMatchObject({ ok: true });

    expect(m.calendar.events.get(m.eventId)).toMatchObject({
      start: new Date(LAST_WEEK),
      end: new Date(LAST_WEEK_END),
    });
    expect(m.calendar.sends).toEqual(["patch"]);
    expect((await m.now()).booking).toMatchObject({ googleStatus: "synced", googleErrorId: null });

    await m.remove();
    expect(await m.reconcile()).toMatchObject({ ok: true });

    expect(m.calendar.sends).toEqual(["patch"]);
    expect((await m.now()).booking.googleStatus).toBe("synced");
  });

  it("removes the event when the meeting is deleted before Google heard of the move", async () => {
    const m = await sentMeeting();

    await m.move(LAST_WEEK);
    await m.remove();
    expect(await m.reconcile()).toMatchObject({ ok: true });

    expect(m.calendar.sends).toEqual(["remove"]);
    expect((await m.now()).booking.googleStatus).toBe("synced");
  });

  it("moves the same event again when the activity goes back to the future", async () => {
    const m = await sentMeeting();
    await m.move(LAST_WEEK);
    await m.reconcile();

    await m.move(at("15:00"));
    await m.reconcile();

    expect(m.calendar.sends).toEqual(["patch", "patch"]);
    expect(m.calendar.events.get(m.eventId)?.start).toEqual(new Date(at("15:00")));
  });

  it("neither asks for a Meet link nor reports one as refused", async () => {
    const m = await sentMeeting("google_meet");
    const held = m.calendar.events.get(m.eventId);
    if (held === undefined) throw calendarError(ERROR_IDS.SCHED_EVENT_GONE);
    m.calendar.markDeleted(m.eventId);
    m.calendar.events.set(m.eventId, { ...held, meetRequestId: null });

    await m.move(LAST_WEEK);
    expect(await m.reconcile()).toMatchObject({ ok: true });

    expect(m.calendar.events.get(m.eventId)).toMatchObject({
      start: new Date(LAST_WEEK),
      meetRequestId: null,
    });
    expect(m.waits).toEqual([]);
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
  });

  it("does not create the event again when it was deleted in Google", async () => {
    const m = await sentMeeting();
    m.calendar.markDeleted(m.eventId);

    await m.move(LAST_WEEK);
    expect(await m.reconcile()).toMatchObject({ ok: true });

    expect(m.calendar.sends).toEqual([]);
    expect((await m.now()).booking.googleStatus).toBe("synced");
  });

  it.each([
    "get",
    "patch",
  ])("returns a failed %s so the change is tried again", async (operation) => {
    const m = await sentMeeting();
    await m.move(LAST_WEEK);
    m.calendar.failNext(operation, unavailable());

    expect(await m.reconcile()).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE },
    });

    expect((await m.now()).booking.googleStatus).toBe("pending");
  });

  it("is not called sent when the calendar is not connected", async () => {
    const m = await sentMeeting();
    await m.move(LAST_WEEK);

    const down = failing(m.deps, ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED);
    expect(await m.reconcile(false, down)).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED },
    });
  });
});

describe("a meeting that ended before its invite went out", () => {
  it("is recorded as failed at once, and the host is told", async () => {
    const m = await syncMeeting(h.db, meeting);

    await runAfterTheEnd(m);

    expect(m.calendar.sends).toEqual([]);
    expect((await m.now()).booking).toMatchObject({
      googleStatus: "failed",
      googleErrorId: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE,
    });
    expect(await notificationsOf(h.db, m.host.id)).toMatchObject([
      { type: "meeting_invite_failed", payload: { event: "invite_failed" } },
    ]);
  });

  it("is recorded as failed when Google is still down on the last attempt", async () => {
    const m = await syncMeeting(h.db, meeting);
    m.calendar.failNext("get", unavailable());

    await runAfterTheEnd(m, true);

    expect((await m.now()).booking.googleStatus).toBe("failed");
    expect(await notificationsOf(h.db, m.host.id)).toHaveLength(1);
  });

  it.each([
    ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE,
    ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED,
  ])("is recorded as failed when the calendar cannot be opened at all, with %s", async (id) => {
    const m = await syncMeeting(h.db, meeting);

    await runAfterTheEnd(m, true, failing(m.deps, id));

    expect((await m.now()).booking).toMatchObject({ googleStatus: "failed", googleErrorId: id });
    expect(await notificationsOf(h.db, m.host.id)).toMatchObject([
      { payload: { event: "not_checked" } },
    ]);
  });

  it("is tried again, not called sent, while the calendar still has attempts left", async () => {
    const m = await syncMeeting(h.db, meeting);
    m.calendar.failNext("get", unavailable());

    await expect(runAfterTheEnd(m)).rejects.toMatchObject({
      id: ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE,
    });

    expect((await m.now()).booking.googleStatus).toBe("pending");
  });

  it("is recorded as failed when the replacement for a deleted event never went out", async () => {
    const m = await sentMeeting();
    m.calendar.markDeleted(m.eventId);
    await m.move(at("10:00", "09"));
    const down = {
      ...m.calendar,
      insert: (id: string, body: EventBody, on: AbortSignal) =>
        id === m.eventId ? m.calendar.insert(id, body, on) : Promise.resolve(err(unavailable())),
    };
    expect(await m.reconcile(false, withClient(m.deps, down))).toMatchObject({ ok: false });

    const after = { ...m.deps, now: () => new Date(at("10:30", "09")) };
    await handleGoogleJob(
      h.db,
      after,
      { bookingId: m.id, revision: await m.revision(), finalAttempt: false },
      signal,
    );

    expect((await m.now()).booking.googleStatus).toBe("failed");
    expect(await notificationsOf(h.db, m.host.id)).toMatchObject([
      { payload: { event: "invite_failed" } },
    ]);
  });

  it("needs nothing when it was cancelled too", async () => {
    const m = await syncMeeting(h.db, meeting);
    await cancel(h.db, m.id);

    await runAfterTheEnd(m);

    expect(m.calendar.sends).toEqual([]);
    expect((await m.now()).booking.googleStatus).toBe("synced");
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
  });
});
