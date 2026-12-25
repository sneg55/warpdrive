import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, schedulingLinks } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { cancelBooking, rescheduleBooking } from "./manage";
import { bookedMeeting, rows } from "./manageFixtures.test-helpers";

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

type Made = Awaited<ReturnType<typeof bookedMeeting>>;

function startTheMeeting(m: Made): Promise<void> {
  m.clock.now = new Date(at("10:00"));
  return Promise.resolve();
}

async function rescheduleWhile(change: (m: Made) => Promise<unknown>) {
  const m = await bookedMeeting(h.db, meeting);
  const during = {
    ...m.deps,
    resolveCalendar: async (hostId: string, abort: AbortSignal) => {
      await change(m);
      return m.deps.resolveCalendar(hostId, abort);
    },
  };
  const request = { manageToken: m.manageToken, start: at("14:00") };
  const r = await rescheduleBooking(h.db, during, request, signal);
  return { r, stored: await rows(h.db, m.booking.id) };
}

const patchLink = (patch: Partial<typeof schedulingLinks.$inferInsert>) => (m: Made) =>
  h.db.update(schedulingLinks).set(patch).where(eq(schedulingLinks.id, m.link.id));

const patchActivity = (patch: Partial<typeof activities.$inferInsert>) => (m: Made) =>
  h.db.update(activities).set(patch).where(eq(activities.id, m.activity.id));

describe("reschedule when things change while Google is asked", () => {
  it.each([
    [
      "the meeting is cancelled",
      ERROR_IDS.SCHED_BOOKING_CANCELLED,
      (m: Made) => cancelBooking(h.db, m.deps, m.manageToken, signal),
    ],
    ["the meeting starts", ERROR_IDS.SCHED_BOOKING_STARTED, startTheMeeting],
    ["the link is deleted", ERROR_IDS.SCHED_UNAVAILABLE, patchLink({ deletedAt: new Date() })],
    [
      "the owner moves the meeting",
      ERROR_IDS.SCHED_SLOT_TAKEN,
      patchActivity({ dueAt: new Date(at("11:00")) }),
    ],
    [
      "the owner lengthens the meeting",
      ERROR_IDS.SCHED_SLOT_TAKEN,
      patchActivity({ durationMinutes: 60 }),
    ],
    [
      "the owner shortens the meeting",
      ERROR_IDS.SCHED_SLOT_TAKEN,
      patchActivity({ durationMinutes: 15 }),
    ],
    [
      "the buffers grow past what Google was asked",
      ERROR_IDS.SCHED_SLOT_TAKEN,
      patchLink({ bufferAfterMinutes: 15 }),
    ],
  ])("refuses when %s", async (_name, id, change) => {
    const { r, stored } = await rescheduleWhile(change);

    expect(r).toMatchObject({ ok: false, error: { id } });
    expect(stored.activity.dueAt).not.toEqual(new Date(at("14:00")));
  });
});
