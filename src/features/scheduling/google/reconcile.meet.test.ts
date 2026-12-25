import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { err } from "@/types/result";
import { startBoss } from "../bookingFixtures.test-helpers";
import { typeId } from "../linkFixtures.test-helpers";
import { jobCount } from "../manageFixtures.test-helpers";
import type { CalendarClient } from "./client";
import {
  calendarError,
  moveMeeting,
  notificationsOf,
  syncMeeting,
  unavailable,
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

const made = () => syncMeeting(h.db, meeting);
const meetOf = (id: string) => `https://meet.google.com/fake-${id}`;

describe("reconcileBooking with Google Meet", () => {
  it("asks for a conference under the event id and writes the link without queuing", async () => {
    const m = await made();
    const jobs = await jobCount(h.db, m.id);

    const r = await m.reconcile();

    expect(r.ok).toBe(true);
    expect(m.calendar.events.get(m.eventId)?.meetRequestId).toBe(m.eventId);
    expect((await m.now()).activity.videoCallUrl).toBe(meetOf(m.eventId));
    expect(await jobCount(h.db, m.id)).toBe(jobs);
  });

  it("waits out a pending conference one second at a time", async () => {
    const m = await made();
    m.calendar.pendConference(2);

    const r = await m.reconcile();

    expect(r.ok).toBe(true);
    expect(m.waits).toEqual([1000, 1000, 1000]);
    expect(m.calendar.calls).toEqual(["get", "insert", "get", "get", "get"]);
    expect((await m.now()).activity.videoCallUrl).toBe(meetOf(m.eventId));
  });

  it("gives up after 5 reads as retryable, then finds the conference on the retry", async () => {
    const m = await made();
    m.calendar.pendConference(6);

    const first = await m.reconcile();
    const pendingStatus = (await m.now()).booking.googleStatus;
    const second = await m.reconcile();

    expect(first).toMatchObject({ ok: false, error: { id: "E_SCHED_013" } });
    expect(pendingStatus).toBe("pending");
    expect(second.ok).toBe(true);
    expect((await m.now()).activity.videoCallUrl).toBe(meetOf(m.eventId));
    expect(await notificationsOf(h.db, m.host.id)).toEqual([]);
  });

  it.each([
    "pending",
    "a failed read",
  ])("counts %s on the final attempt as Meet refused", async (how) => {
    const m = await made();
    m.calendar.pendConference(99);
    let reads = 0;
    const broken: CalendarClient = {
      ...m.calendar,
      get: (id, signal) =>
        ++reads > 1 ? Promise.resolve(err(unavailable())) : m.calendar.get(id, signal),
    };

    const r = await m.reconcile(true, how === "pending" ? m.deps : withClient(m.deps, broken));

    expect(r.ok).toBe(true);
    expect((await m.now()).booking).toMatchObject({
      googleStatus: "synced",
      googleErrorId: "E_SCHED_016",
    });
  });

  it.each([
    "status",
    "error",
  ] as const)("sends the invite without a conference when Meet is refused by %s", async (how) => {
    const m = await made();
    m.calendar.refuseConference(how);

    const r = await m.reconcile();

    expect(r.ok).toBe(true);
    expect(m.calendar.events.size).toBe(1);
    expect((await m.now()).booking).toMatchObject({
      googleStatus: "synced",
      googleErrorId: "E_SCHED_016",
    });
    expect((await m.now()).activity.videoCallUrl).toBeNull();
    const sent = await notificationsOf(h.db, m.host.id);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: "meeting_invite_failed",
      payload: { event: "meet_refused", inviteeName: "Jane Doe" },
    });
  });

  it("notifies a refused conference once when the same job runs again", async () => {
    const m = await made();
    m.calendar.refuseConference("status");

    await m.reconcile();
    await m.reconcile();

    expect(await notificationsOf(h.db, m.host.id)).toHaveLength(1);
  });

  it("reports a denial that stays after dropping the conference request", async () => {
    const m = await made();
    const bodies: (string | null)[] = [];
    const denying: CalendarClient = {
      ...m.calendar,
      insert: (_id, body) => {
        bodies.push(body.meetRequestId);
        return Promise.resolve(err(calendarError(ERROR_IDS.SCHED_CALENDAR_DENIED)));
      },
    };

    const r = await m.reconcile(false, withClient(m.deps, denying));

    expect(r).toMatchObject({ ok: false, error: { id: "E_SCHED_011" } });
    expect(bodies).toEqual([m.eventId, null]);
  });

  it("never overwrites a video link already on the activity", async () => {
    const m = await made();
    await h.db
      .update(activities)
      .set({ videoCallUrl: "https://zoom.example.com/room" })
      .where(eq(activities.id, m.activity.id));

    await m.reconcile();

    expect(m.calendar.events.get(m.eventId)?.meetRequestId).toBeNull();
    expect((await m.now()).activity.videoCallUrl).toBe("https://zoom.example.com/room");
  });

  it("keeps a video link the owner added while Google was creating the conference", async () => {
    const m = await made();
    const racing: CalendarClient = {
      ...m.calendar,
      insert: async (id, body, signal) => {
        await h.db
          .update(activities)
          .set({ videoCallUrl: "https://zoom.example.com/late" })
          .where(eq(activities.id, m.activity.id));
        return m.calendar.insert(id, body, signal);
      },
    };

    const r = await m.reconcile(false, withClient(m.deps, racing));

    expect(r.ok).toBe(true);
    expect((await m.now()).activity.videoCallUrl).toBe("https://zoom.example.com/late");
  });

  it("asks for no second conference and keeps its link out of the description", async () => {
    const m = await made();
    await m.reconcile();
    await moveMeeting(h.db, m.activity.id, "2030-01-08T11:00:00.000Z");

    await m.reconcile();

    expect(m.calendar.sends).toEqual(["insert", "patch"]);
    const body = m.calendar.events.get(m.eventId);
    expect(body?.meetRequestId).toBeNull();
    expect(body?.description).not.toContain("meet.google.com");
  });
});
