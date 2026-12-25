import { describe, expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { createFakeCalendar } from "./calendarFake.test-helpers";
import type { EventBody } from "./google/client";

const signal = new AbortController().signal;
const at = (time: string) => new Date(`2027-01-04T${time}:00.000Z`);
const body: EventBody = {
  summary: "Intro",
  description: "",
  location: null,
  start: at("10:00"),
  end: at("10:30"),
  attendeeEmail: "jane@example.com",
  attendeeName: "Jane",
  meetRequestId: "booking-1",
};
const plain = { ...body, meetRequestId: null };
const ID = "event1";
const gone = { ok: false, error: { id: ERROR_IDS.SCHED_EVENT_GONE } };
const exists = { ok: false, error: { id: ERROR_IDS.SCHED_EVENT_EXISTS } };
const refusedId = { ok: false, error: { id: ERROR_IDS.SCHED_CALENDAR_DENIED } };
const conference = (state: string) => ({ ok: true, value: { conference: state } });

describe("fake calendar", () => {
  it("answers a repeated insert with EVENT_EXISTS and keeps the first event", async () => {
    const fake = createFakeCalendar();
    expect(await fake.insert(ID, body, signal)).toMatchObject(conference("ready"));
    expect(await fake.insert(ID, plain, signal)).toMatchObject(exists);
    expect(fake.events.get(ID)).toEqual(body);
  });

  it.each([
    "3f2b8c1e-9a4d-4e7b-8f10-2c6d5a9b0e14",
    "abcd",
    "a".repeat(1025),
    "ABCDE",
    "vwxyz",
  ])("refuses the event id %s as Google would", async (id) => {
    const fake = createFakeCalendar();
    expect(await fake.insert(id, body, signal)).toMatchObject(refusedId);
    expect(fake.events.size).toBe(0);
  });

  it.each([
    "0123v",
    "3f2b8c1e9a4d4e7b8f102c6d5a9b0e14",
    "a".repeat(1024),
  ])("accepts the event id %s", async (id) => {
    const fake = createFakeCalendar();
    expect((await fake.insert(id, body, signal)).ok).toBe(true);
  });

  it("counts only the writes that changed the calendar, and returns their contents", async () => {
    const fake = createFakeCalendar();
    await fake.insert(ID, body, signal);
    await fake.insert(ID, body, signal);
    await fake.patch(ID, { ...plain, location: "Room 2" }, signal);
    await fake.get(ID, signal);

    expect(fake.sends).toEqual(["insert", "patch"]);
    expect(await fake.get(ID, signal)).toMatchObject({
      ok: true,
      value: { summary: "Intro", location: "Room 2", start: at("10:00"), end: at("10:30") },
    });
    await fake.remove(ID, signal);
    expect(fake.sends).toEqual(["insert", "patch", "remove"]);
  });

  it("keeps the attendee it holds when a patch names another", async () => {
    const fake = createFakeCalendar();
    await fake.insert(ID, body, signal);
    const other = { ...plain, attendeeEmail: "sam@example.com", attendeeName: "Sam" };
    await fake.patch(ID, other, signal);
    expect(fake.events.get(ID)).toMatchObject({
      attendeeEmail: "jane@example.com",
      attendeeName: "Jane",
    });
  });

  it("keeps the conference on a patch without a Meet request", async () => {
    const fake = createFakeCalendar();
    await fake.insert(ID, body, signal);
    const patched = await fake.patch(ID, { ...plain, summary: "Moved" }, signal);
    expect(patched).toMatchObject({
      ok: true,
      value: { conference: "ready", hangoutLink: expect.any(String) },
    });
    expect(fake.events.get(ID)?.summary).toBe("Moved");
  });

  it("has no conference without a Meet request, until a patch asks for one", async () => {
    const fake = createFakeCalendar();
    expect(await fake.insert(ID, plain, signal)).toMatchObject(conference("none"));
    expect(await fake.patch(ID, body, signal)).toMatchObject(conference("ready"));
  });

  it("treats unknown and deleted events as gone and keeps a deleted id reserved", async () => {
    const fake = createFakeCalendar();
    expect(await fake.get("nope1", signal)).toMatchObject(gone);
    expect(await fake.patch("nope1", body, signal)).toMatchObject(gone);
    expect(await fake.remove("nope1", signal)).toMatchObject(gone);
    await fake.insert(ID, body, signal);
    fake.markDeleted(ID);
    expect(await fake.get(ID, signal)).toMatchObject(gone);
    expect(await fake.patch(ID, body, signal)).toMatchObject(gone);
    expect(await fake.insert(ID, body, signal)).toMatchObject(exists);
    expect(fake.events.has(ID)).toBe(false);
  });

  it("removes an event once", async () => {
    const fake = createFakeCalendar();
    await fake.insert(ID, body, signal);
    expect(await fake.remove(ID, signal)).toEqual({ ok: true, value: undefined });
    expect(await fake.remove(ID, signal)).toMatchObject(gone);
  });

  it("keeps a conference pending for the given number of reads", async () => {
    const fake = createFakeCalendar();
    fake.pendConference(2);
    expect(await fake.insert(ID, body, signal)).toMatchObject(conference("pending"));
    expect(await fake.get(ID, signal)).toMatchObject(conference("pending"));
    expect(await fake.get(ID, signal)).toMatchObject(conference("pending"));
    expect(await fake.get(ID, signal)).toMatchObject(conference("ready"));
  });

  it("refuses a conference but still creates the event", async () => {
    const fake = createFakeCalendar();
    fake.refuseConference("status");
    expect(await fake.insert(ID, body, signal)).toMatchObject({
      ok: true,
      value: { conference: "failed", hangoutLink: null },
    });
    expect(fake.events.has(ID)).toBe(true);
  });

  it("fails exactly the next call of a method, recording it and changing nothing", async () => {
    const fake = createFakeCalendar();
    const error = new AppError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE, "down");
    fake.failNext("insert", error);
    expect(await fake.insert(ID, body, signal)).toEqual({ ok: false, error });
    expect(fake.events.size).toBe(0);
    expect((await fake.insert(ID, body, signal)).ok).toBe(true);
    expect(fake.calls).toEqual(["insert", "insert"]);
  });

  it("answers freeBusy with the busy intervals that overlap the range", async () => {
    const fake = createFakeCalendar();
    const inside = { start: at("10:00"), end: at("11:00") };
    fake.busy.push(inside, { start: at("18:00"), end: at("19:00") });
    expect(await fake.freeBusy({ start: at("09:00"), end: at("17:00") }, signal)).toEqual({
      ok: true,
      value: [inside],
    });
    expect(fake.calls).toEqual(["freeBusy"]);
  });
});
