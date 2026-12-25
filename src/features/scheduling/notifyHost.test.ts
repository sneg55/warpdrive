import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { activities } from "@/db/schema";
import { makeTestDb, type TestDb } from "@/test/db";
import { at } from "./bookingFixtures.test-helpers";
import { notificationsOf, syncMeeting } from "./google/syncFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { seedDeal } from "./manageFixtures.test-helpers";
import { notifyHost } from "./notifyHost";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});

describe("notifyHost", () => {
  it.each([
    ["booked", "meeting_booked"],
    ["rescheduled", "meeting_changed"],
    ["cancelled", "meeting_changed"],
    ["invite_failed", "meeting_invite_failed"],
    ["meet_refused", "meeting_invite_failed"],
  ] as const)("sends %s to the host as %s", async (event, type) => {
    const m = await syncMeeting(h.db, meeting);
    const dealId = await seedDeal(h.db);

    const activity = { ...m.activity, dealId };
    await notifyHost(h.db, { event, booking: m.booking, activity, signal });

    const [sent, ...rest] = await notificationsOf(h.db, m.host.id);
    expect(rest).toEqual([]);
    expect(sent).toMatchObject({
      type,
      actorId: null,
      entityType: "deal",
      entityId: dealId,
      payload: {
        event,
        activityId: m.activity.id,
        meetingName: "Intro call",
        inviteeName: "Jane Doe",
        startsAt: at("10:00"),
      },
    });
  });

  it("points at the deal first and carries no activity id once it is deleted", async () => {
    const m = await syncMeeting(h.db, meeting);
    const dealId = await seedDeal(h.db);
    const [deleted] = await h.db
      .update(activities)
      .set({ dealId, deletedAt: new Date() })
      .where(eq(activities.id, m.activity.id))
      .returning();

    await notifyHost(h.db, {
      event: "cancelled",
      booking: m.booking,
      activity: deleted ?? m.activity,
      signal,
    });

    const [sent] = await notificationsOf(h.db, m.host.id);
    expect(sent).toMatchObject({ entityType: "deal", entityId: dealId });
    expect(sent?.payload).toMatchObject({ activityId: null });
  });

  it("logs a failure with ids only and does not throw", async () => {
    const m = await syncMeeting(h.db, meeting);
    const logged = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const booking = { ...m.booking, hostId: "not-a-uuid" };

    await notifyHost(h.db, { event: "booked", booking, activity: m.activity, signal });

    expect(logged).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logged.mock.calls)).not.toContain("Jane");
    logged.mockRestore();
  });
});
