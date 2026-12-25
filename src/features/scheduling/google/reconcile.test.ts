import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { err, ok } from "@/types/result";
import { at } from "../bookingFixtures.test-helpers";
import { typeId } from "../linkFixtures.test-helpers";
import type { CalendarClient } from "./client";
import { reconcileBooking } from "./reconcile";
import {
  calendarError,
  moveMeeting,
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

const made = () => syncMeeting(h.db, meeting, { videoMode: "none" });

describe("reconcileBooking", () => {
  it("inserts a booking never sent, under its stored event id, and marks it synced", async () => {
    const m = await made();

    const r = await m.reconcile();

    expect(r.ok).toBe(true);
    expect(m.calendar.calls).toEqual(["get", "insert"]);
    expect(m.calendar.events.get(m.eventId)).toMatchObject({
      attendeeEmail: "jane@example.com",
      attendeeName: "Jane Doe",
      start: new Date(at("10:00")),
      end: new Date(at("10:30")),
      meetRequestId: null,
    });
    expect((await m.now()).booking).toMatchObject({ googleStatus: "synced", googleErrorId: null });
  });

  it("patches a booking sent before with the current time and location", async () => {
    const m = await made();
    await m.reconcile();
    await moveMeeting(h.db, m.activity.id, at("11:00"));
    await h.db
      .update(activities)
      .set({ location: "Room 4" })
      .where(eq(activities.id, m.activity.id));
    m.calendar.calls.length = 0;

    await m.reconcile();

    expect(m.calendar.calls).toEqual(["get", "patch"]);
    expect(m.calendar.events.size).toBe(1);
    expect(m.calendar.events.get(m.eventId)).toMatchObject({
      start: new Date(at("11:00")),
      end: new Date(at("11:30")),
      location: "Room 4",
    });
  });

  it("patches when the insert answers that the event already exists", async () => {
    const m = await made();
    await m.reconcile();
    await moveMeeting(h.db, m.activity.id, at("11:00"));
    m.calendar.calls.length = 0;
    m.calendar.failNext("get", calendarError(ERROR_IDS.SCHED_EVENT_GONE));

    const r = await m.reconcile();

    expect(r.ok).toBe(true);
    expect(m.calendar.calls).toEqual(["get", "insert", "get", "patch"]);
    expect((await m.now()).booking.googleEventId).toBe(m.eventId);
  });

  it("leaves one event when an insert was applied but its answer was lost", async () => {
    const m = await made();
    const lost: CalendarClient = {
      ...m.calendar,
      insert: async (id, body, signal) => {
        await m.calendar.insert(id, body, signal);
        return err(unavailable());
      },
    };

    const first = await m.reconcile(false, withClient(m.deps, lost));
    const second = await m.reconcile();

    expect(first).toMatchObject({ ok: false, error: { id: "E_SCHED_013" } });
    expect(second.ok).toBe(true);
    expect(m.calendar.events.size).toBe(1);
  });

  it("saves a new event id before inserting when the event was deleted in Google", async () => {
    const m = await made();
    await m.reconcile();
    m.calendar.markDeleted(m.eventId);
    await moveMeeting(h.db, m.activity.id, at("11:00"));
    const storedAtInsert: string[] = [];
    const spying: CalendarClient = {
      ...m.calendar,
      insert: async (id, body, signal) => {
        storedAtInsert.push(`${(await m.now()).booking.googleEventId === id}`);
        return m.calendar.insert(id, body, signal);
      },
    };

    const r = await m.reconcile(false, withClient(m.deps, spying));

    const { booking } = await m.now();
    expect(r.ok).toBe(true);
    expect(booking.googleEventId).toMatch(/^[0-9a-f]{32}$/);
    expect(booking.googleEventId).not.toBe(m.eventId);
    expect(storedAtInsert).toEqual(["true", "true"]);
    expect([...m.calendar.events.keys()]).toEqual([booking.googleEventId]);
  });

  it("retries when the event is deleted between the read and the patch", async () => {
    const m = await made();
    await m.reconcile();
    await moveMeeting(h.db, m.activity.id, at("11:00"));
    const vanishing: CalendarClient = {
      ...m.calendar,
      patch: (id, body, signal) => {
        m.calendar.markDeleted(id);
        return m.calendar.patch(id, body, signal);
      },
    };

    const first = await m.reconcile(false, withClient(m.deps, vanishing));
    const second = await m.reconcile();

    expect(first).toMatchObject({ ok: false, error: { id: "E_SCHED_013" } });
    expect(second.ok).toBe(true);
    expect([...m.calendar.events.keys()]).toEqual([(await m.now()).booking.googleEventId]);
    expect((await m.now()).booking.googleEventId).not.toBe(m.eventId);
  });

  it("returns the reason when the host has no calendar", async () => {
    const m = await made();
    const gone = {
      ...m.deps,
      resolveCalendar: () =>
        Promise.resolve(err(calendarError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED))),
    };

    const r = await m.reconcile(false, gone);

    expect(r).toMatchObject({ ok: false, error: { id: "E_SCHED_010" } });
  });

  it("does nothing for a booking that does not exist", async () => {
    const m = await made();

    const r = await reconcileBooking(
      h.db,
      withClient(m.deps, m.calendar),
      { bookingId: "00000000-0000-4000-8000-000000000000", revision: 0, finalAttempt: false },
      new AbortController().signal,
    );

    expect(r).toEqual(ok(undefined));
    expect(m.calendar.calls).toEqual([]);
  });
});
