import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, schedulingBookings } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { at } from "../bookingFixtures.test-helpers";
import { typeId } from "../linkFixtures.test-helpers";
import type { CalendarClient } from "./client";
import { moveMeeting, syncMeeting, withClient } from "./syncFixtures.test-helpers";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});

const made = () => syncMeeting(h.db, meeting);
const meetOf = (id: string) => `https://meet.google.com/fake-${id}`;
const TYPED = "https://zoom.example.com/room";

async function deletedInGoogle() {
  const m = await made();
  await m.reconcile();
  m.calendar.markDeleted(m.eventId);
  await moveMeeting(h.db, m.activity.id, at("11:00"));
  return m;
}

async function typeUrl(activityId: string) {
  await h.db.update(activities).set({ videoCallUrl: TYPED }).where(eq(activities.id, activityId));
}

describe("running again when Google already matches", () => {
  it("sends one insert and no patch after a retry for a pending conference", async () => {
    const m = await made();
    m.calendar.pendConference(6);

    await m.reconcile();
    await m.reconcile();

    expect(m.calendar.sends).toEqual(["insert"]);
    expect((await m.now()).activity.videoCallUrl).toBe(meetOf(m.eventId));
  });

  it("sends nothing when the job is repeated", async () => {
    const m = await made();
    await m.reconcile();

    await m.reconcile();

    expect(m.calendar.sends).toEqual(["insert"]);
    expect((await m.now()).booking.googleStatus).toBe("synced");
  });

  it.each([
    ["location", { location: "Room 9" }],
    ["end", { endAt: new Date(at("10:45")) }],
  ])("patches when the %s changes", async (_field, change) => {
    const m = await made();
    await m.reconcile();
    await h.db.update(activities).set(change).where(eq(activities.id, m.activity.id));

    await m.reconcile();

    expect(m.calendar.sends).toEqual(["insert", "patch"]);
  });
});

it("patches the event when only the description differs", async () => {
  const m = await made();
  await m.reconcile();
  const description = "Bring the contract.";
  await h.db.update(schedulingBookings).set({ description }).where(eq(schedulingBookings.id, m.id));

  await m.reconcile();

  expect(m.calendar.sends).toEqual(["insert", "patch"]);
  expect(m.calendar.events.get(m.eventId)?.description).toContain(description);
});

describe("a replacement event for a Meet booking", () => {
  it("gets its own conference, and the activity and booking take its link", async () => {
    const m = await deletedInGoogle();

    const r = await m.reconcile();

    const { booking, activity } = await m.now();
    const body = m.calendar.events.get(booking.googleEventId);
    expect(r.ok).toBe(true);
    expect(body?.meetRequestId).toBe(booking.googleEventId);
    expect(body?.description).not.toContain("meet.google.com");
    expect(activity.videoCallUrl).toBe(meetOf(booking.googleEventId));
    expect(booking.googleMeetUrl).toBe(meetOf(booking.googleEventId));
  });

  it("asks for none and keeps a link the owner typed", async () => {
    const m = await deletedInGoogle();
    await typeUrl(m.activity.id);

    await m.reconcile();

    const { booking, activity } = await m.now();
    expect(m.calendar.events.get(booking.googleEventId)?.meetRequestId).toBeNull();
    expect(activity.videoCallUrl).toBe(TYPED);
  });

  it("keeps a link typed while Google was creating its conference", async () => {
    const m = await deletedInGoogle();
    const racing: CalendarClient = {
      ...m.calendar,
      insert: async (id, body, signal) => {
        await typeUrl(m.activity.id);
        return m.calendar.insert(id, body, signal);
      },
    };

    await m.reconcile(false, withClient(m.deps, racing));

    expect((await m.now()).activity.videoCallUrl).toBe(TYPED);
  });
});

describe("a replacement event whose Meet link Google refuses", () => {
  async function refusedReplacement() {
    const m = await deletedInGoogle();
    m.calendar.refuseConference("status");
    return m;
  }

  it("takes the deleted event's link off the activity and the booking", async () => {
    const m = await refusedReplacement();
    expect((await m.now()).activity.videoCallUrl).toBe(meetOf(m.eventId));

    expect(await m.reconcile()).toMatchObject({ ok: true });

    const { booking, activity } = await m.now();
    expect(activity.videoCallUrl).toBeNull();
    expect(booking).toMatchObject({
      googleMeetUrl: null,
      googleStatus: "synced",
      googleErrorId: ERROR_IDS.SCHED_MEET_REFUSED,
    });
  });

  it("keeps a link the owner typed while Google was refusing", async () => {
    const m = await refusedReplacement();
    const racing: CalendarClient = {
      ...m.calendar,
      insert: async (id, body, signal) => {
        await typeUrl(m.activity.id);
        return m.calendar.insert(id, body, signal);
      },
    };

    await m.reconcile(false, withClient(m.deps, racing));

    expect((await m.now()).activity.videoCallUrl).toBe(TYPED);
  });

  it("leaves the link to the newer change when the refusal comes from an older job", async () => {
    const m = await refusedReplacement();
    const overtaken: CalendarClient = {
      ...m.calendar,
      insert: async (id, body, signal) => {
        const googleRevision = (await m.revision()) + 1;
        await h.db
          .update(schedulingBookings)
          .set({ googleRevision })
          .where(eq(schedulingBookings.id, m.id));
        return m.calendar.insert(id, body, signal);
      },
    };

    await m.reconcile(false, withClient(m.deps, overtaken));

    const { booking, activity } = await m.now();
    expect(activity.videoCallUrl).toBe(meetOf(m.eventId));
    expect(booking.googleMeetUrl).toBe(meetOf(m.eventId));
  });
});

describe("the job's time limit during the conference wait", () => {
  async function timingOut() {
    const m = await made();
    m.calendar.pendConference(99);
    const limit = new AbortController();
    const deps = {
      ...m.deps,
      wait: (_ms: number, signal: AbortSignal) => {
        limit.abort(new DOMException("too slow", "TimeoutError"));
        return Promise.reject(signal.reason as Error);
      },
    };
    return { ...m, deps, signal: limit.signal };
  }

  it("counts as Meet refused on the final attempt, because the invite went out", async () => {
    const m = await timingOut();

    const r = await m.reconcile(true, m.deps, m.signal);

    expect(r.ok).toBe(true);
    expect((await m.now()).booking).toMatchObject({
      googleStatus: "synced",
      googleErrorId: "E_SCHED_016",
    });
  });

  it("stays an abort before the final attempt", async () => {
    const m = await timingOut();

    await expect(m.reconcile(false, m.deps, m.signal)).rejects.toMatchObject({
      name: "TimeoutError",
    });
  });
});
