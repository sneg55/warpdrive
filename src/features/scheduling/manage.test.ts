import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { activities, schedulingLinks } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { rescheduleBooking } from "./manage";
import {
  bookedMeeting,
  jobCount,
  markSynced,
  nextActivityAt,
  rows,
  seedDeal,
} from "./manageFixtures.test-helpers";
import { offeredSlots } from "./offered";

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

const made = (...args: [Parameters<typeof bookedMeeting>[2]?, { dealId?: string }?]) =>
  bookedMeeting(h.db, meeting, ...args);

const interval = (from: string, to: string, day?: string) => ({
  start: new Date(at(from, day)),
  end: new Date(at(to, day)),
});

describe("rescheduleBooking", () => {
  it("moves a meeting onto a time that overlaps its own", async () => {
    const dealId = await seedDeal(h.db);
    const patch = {
      kind: "specific" as const,
      weeklyHours: null,
      durationMinutes: 60,
      offeredStarts: [at("10:00"), at("10:30")],
    };
    const { booking, activity, manageToken, deps, calendar } = await made(patch, { dealId });
    calendar.busy.push(interval("10:00", "11:00"));
    await markSynced(h.db, booking.id);

    const r = await rescheduleBooking(h.db, deps, { manageToken, start: at("10:30") }, signal);

    expect(r).toMatchObject({
      ok: true,
      value: {
        before: { id: activity.id, dueAt: new Date(at("10:00")) },
        after: { id: activity.id, dueAt: new Date(at("10:30")), durationMinutes: 60 },
        booking: { id: booking.id, googleStatus: "pending", googleErrorId: null },
      },
    });
    expect((await rows(h.db, booking.id)).activity.dueAt).toEqual(new Date(at("10:30")));
    expect(await nextActivityAt(h.db, dealId)).toBe(at("10:30"));
    expect(await jobCount(h.db, booking.id)).toBe(2);
  });

  it.each([60, null])("keeps the booked length with activity duration %s", async (duration) => {
    const made60 = await made({ durationMinutes: 60 });
    const { link, activity, booking, manageToken, deps, calendar } = made60;
    await h.db
      .update(activities)
      .set({ durationMinutes: duration })
      .where(eq(activities.id, activity.id));
    await h.db
      .update(schedulingLinks)
      .set({ durationMinutes: 30 })
      .where(eq(schedulingLinks.id, link.id));
    calendar.busy.push(interval("14:30", "15:00"));
    const move = (time: string) =>
      rescheduleBooking(h.db, deps, { manageToken, start: at(time) }, signal);

    expect(await move("14:00")).toMatchObject({
      ok: false,
      error: { id: ERROR_IDS.SCHED_SLOT_TAKEN },
    });
    expect((await rows(h.db, booking.id)).activity.dueAt).toEqual(new Date(at("10:00")));
    expect(await jobCount(h.db, booking.id)).toBe(1);
    expect(await move("15:00")).toMatchObject({
      ok: true,
      value: { after: { durationMinutes: duration, dueAt: new Date(at("15:00")) } },
    });
  });

  it("moves a stored end with its start and keeps that length", async () => {
    const { activity, manageToken, deps } = await made();
    await h.db
      .update(activities)
      .set({ endAt: new Date(at("11:30")) })
      .where(eq(activities.id, activity.id));

    const r = await rescheduleBooking(h.db, deps, { manageToken, start: at("13:30") }, signal);

    expect(r).toMatchObject({ ok: true, value: { after: { endAt: new Date(at("15:00")) } } });
  });

  it("moves a meeting whose end the owner set to its start", async () => {
    const { activity, manageToken, deps } = await made();
    await h.db
      .update(activities)
      .set({ endAt: activity.dueAt })
      .where(eq(activities.id, activity.id));

    const r = await rescheduleBooking(h.db, deps, { manageToken, start: at("14:00") }, signal);

    expect(r).toMatchObject({ ok: true, value: { after: { endAt: new Date(at("14:00")) } } });
  });

  it.each([
    ["10:00"],
    ["10:07"],
  ])("writes and queues nothing when already at %s, even with Google down", async (time) => {
    const { booking, activity, manageToken, deps, calendar } = await made();
    await h.db
      .update(activities)
      .set({ dueAt: new Date(at(time)) })
      .where(eq(activities.id, activity.id));
    const stored = await rows(h.db, booking.id);
    calendar.failNext("freeBusy", new AppError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, "down"));

    const r = await rescheduleBooking(h.db, deps, { manageToken, start: at(time) }, signal);

    expect(r.ok).toBe(true);
    expect(await rows(h.db, booking.id)).toEqual(stored);
    expect(await jobCount(h.db, booking.id)).toBe(1);
  });

  it("asks Google afresh rather than trusting the browsing cache", async () => {
    const { host, link, manageToken, deps, calendar } = await made();
    const browse = {
      link,
      hostId: host.id,
      range: interval("00:00", "23:00"),
      durationMinutes: 30,
      own: null,
      fresh: false,
    };
    await offeredSlots(h.db, deps, browse, signal);
    calendar.busy.push(interval("14:00", "15:00"));

    const r = await rescheduleBooking(h.db, deps, { manageToken, start: at("14:00") }, signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_SLOT_TAKEN } });
  });

  it("is unavailable when Google cannot be asked", async () => {
    const { manageToken, deps, calendar } = await made();
    calendar.failNext("freeBusy", new AppError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, "down"));

    const r = await rescheduleBooking(h.db, deps, { manageToken, start: at("14:00") }, signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_UNAVAILABLE } });
  });

  it.each([
    "tomorrow",
    "1999-01-08T10:00:00.000Z",
    "2101-01-08T10:00:00.000Z",
  ])("refuses the start %s", async (start) => {
    const { manageToken, deps } = await made();

    const r = await rescheduleBooking(h.db, deps, { manageToken, start }, signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.SCHED_INPUT_INVALID } });
  });
});
