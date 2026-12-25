import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { createFakeCalendar } from "./calendarFake.test-helpers";
import { body, range } from "./google/clientTestStubs";

const signal = new AbortController().signal;
const at = (time: string) => new Date(`2027-01-04T${time}:00.000Z`);
const ID = "event1";
const plain = { ...body, meetRequestId: null };

function failure(name: keyof typeof ERROR_IDS, status: number, reason: string) {
  return { ok: false, error: { id: ERROR_IDS[name], context: { status, reason } } };
}
const denied = (reason: string) => failure("SCHED_CALENDAR_DENIED", 400, reason);

describe("fake calendar free/busy", () => {
  it("reports held events along with the hand-filled intervals, until they are deleted", async () => {
    const fake = createFakeCalendar();
    const manual = { start: at("12:00"), end: at("13:00") };
    fake.busy.push(manual);
    await fake.insert(ID, body, signal);
    await fake.insert("event2", { ...body, start: at("18:00"), end: at("19:00") }, signal);
    expect(await fake.freeBusy(range, signal)).toEqual({
      ok: true,
      value: [manual, { start: body.start, end: body.end }],
    });
    fake.markDeleted(ID);
    expect(await fake.freeBusy(range, signal)).toEqual({ ok: true, value: [manual] });
  });

  it.each([
    ["empty", { start: at("10:00"), end: at("10:00") }],
    ["reversed", { start: at("11:00"), end: at("10:00") }],
  ])("refuses an %s range", async (_label, asked) => {
    const fake = createFakeCalendar();
    expect(await fake.freeBusy(asked, signal)).toMatchObject(denied("timeRangeEmpty"));
  });
});

describe("fake calendar event times", () => {
  it.each(["10:00", "09:30"])("refuses an event starting 10:00 and ending %s", async (end) => {
    const fake = createFakeCalendar();
    const bad = { ...body, end: at(end) };
    expect(await fake.insert(ID, bad, signal)).toMatchObject(denied("timeRangeEmpty"));
    expect(fake.events.size).toBe(0);
    await fake.insert(ID, body, signal);
    expect(await fake.patch(ID, bad, signal)).toMatchObject(denied("timeRangeEmpty"));
    expect(fake.events.get(ID)).toEqual(body);
  });
});

describe("fake calendar error contexts", () => {
  it("carry the status and reason Google would send", async () => {
    const fake = createFakeCalendar();
    const unknown = failure("SCHED_EVENT_GONE", 404, "notFound");
    const deleted = failure("SCHED_EVENT_GONE", 410, "deleted");
    expect(await fake.get("nope1", signal)).toMatchObject(unknown);
    expect(await fake.insert("no-such", body, signal)).toMatchObject(denied("invalid"));
    await fake.insert(ID, body, signal);
    expect(await fake.insert(ID, body, signal)).toMatchObject(
      failure("SCHED_EVENT_EXISTS", 409, "duplicate"),
    );
    fake.markDeleted(ID);
    expect(await fake.get(ID, signal)).toMatchObject(deleted);
    expect(await fake.patch(ID, body, signal)).toMatchObject(deleted);
    expect(await fake.remove(ID, signal)).toMatchObject(deleted);
  });
});

describe("fake calendar refusing a conference with an error", () => {
  it("fails an insert that asks for one and holds nothing, but takes it without", async () => {
    const fake = createFakeCalendar();
    fake.refuseConference("error");
    expect(await fake.insert(ID, body, signal)).toMatchObject(denied("invalid"));
    expect(fake.events.size).toBe(0);
    expect(await fake.insert(ID, plain, signal)).toMatchObject({
      ok: true,
      value: { conference: "none" },
    });
  });

  it("fails a patch that asks for one and leaves the event as it was", async () => {
    const fake = createFakeCalendar();
    fake.refuseConference("error");
    await fake.insert(ID, plain, signal);
    const moved = { ...body, summary: "Moved" };
    expect(await fake.patch(ID, moved, signal)).toMatchObject(denied("invalid"));
    expect(fake.events.get(ID)).toEqual(plain);
    expect((await fake.patch(ID, { ...moved, meetRequestId: null }, signal)).ok).toBe(true);
  });
});
