import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activities } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { at } from "../bookingFixtures.test-helpers";
import { typeId } from "../linkFixtures.test-helpers";
import { markSynced } from "../manageFixtures.test-helpers";
import { cancel, syncMeeting, unavailable } from "./syncFixtures.test-helpers";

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

describe("reconcileBooking for a meeting that is off or over", () => {
  it.each([
    ["the booking is cancelled", (m: { id: string }) => cancel(h.db, m.id)],
    [
      "the activity is deleted",
      (m: { activity: { id: string } }) =>
        h.db
          .update(activities)
          .set({ deletedAt: new Date() })
          .where(eq(activities.id, m.activity.id)),
    ],
  ])("removes the event when %s", async (_name, change) => {
    const m = await made();
    await m.reconcile();
    await change(m);
    m.calendar.calls.length = 0;

    const r = await m.reconcile();

    expect(r.ok).toBe(true);
    expect(m.calendar.calls).toEqual(["remove"]);
    expect(m.calendar.events.size).toBe(0);
    expect((await m.now()).booking.googleStatus).toBe("synced");
  });

  it("tries to remove a cancelled booking never sent and accepts that it is gone", async () => {
    const m = await made();
    await cancel(h.db, m.id);

    const r = await m.reconcile();

    expect(r.ok).toBe(true);
    expect(m.calendar.calls).toEqual(["remove"]);
    expect((await m.now()).booking.googleStatus).toBe("synced");
  });

  it("returns the failure of a removal and leaves the status alone", async () => {
    const m = await made();
    await cancel(h.db, m.id);
    m.calendar.failNext("remove", unavailable());

    const r = await m.reconcile();

    expect(r).toMatchObject({ ok: false, error: { id: "E_SCHED_013" } });
    expect((await m.now()).booking.googleStatus).toBe("pending");
  });

  it.each([
    "booked",
    "cancelled",
  ])("writes nothing for a %s meeting whose event has ended too", async (status) => {
    const m = await made();
    await m.reconcile();
    await markSynced(h.db, m.id);
    if (status === "cancelled") await cancel(h.db, m.id);
    await h.db
      .update(activities)
      .set({ location: "Room 4" })
      .where(eq(activities.id, m.activity.id));
    m.calendar.calls.length = 0;
    const atItsEnd = { ...m.deps, now: () => new Date(at("10:30")) };

    const r = await m.reconcile(false, atItsEnd);

    expect(r.ok).toBe(true);
    expect(m.calendar.calls).toEqual(["get"]);
    expect((await m.now()).booking).toMatchObject({ googleStatus: "synced", googleErrorId: null });
  });
});
