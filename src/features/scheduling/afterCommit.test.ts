import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activities, deals } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import { afterBooked, afterCancelled, afterRescheduled } from "./afterCommit";
import { at, startBoss } from "./bookingFixtures.test-helpers";
import { notificationsOf } from "./google/syncFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { cancelBooking, rescheduleBooking } from "./manage";
import { bookedMeeting, seedDeal } from "./manageFixtures.test-helpers";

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

type Meeting = Awaited<ReturnType<typeof bookedMeeting>>;

async function handedOver() {
  const m = await bookedMeeting(h.db, meeting);
  const colleague = await seedUser(h.db);
  await h.db
    .update(activities)
    .set({ assigneeId: colleague.id })
    .where(eq(activities.id, m.activity.id));
  return { ...m, colleague };
}

async function move(m: Meeting) {
  const request = { manageToken: m.manageToken, start: at("14:00") };
  const moved = await rescheduleBooking(h.db, m.deps, request, signal);
  if (!moved.ok) throw moved.error;
  await afterRescheduled(h.db, moved.value);
}

async function cancel(m: Meeting) {
  const cancelled = await cancelBooking(h.db, m.deps, m.manageToken, signal);
  if (!cancelled.ok) throw cancelled.error;
  await afterCancelled(h.db, cancelled.value);
}

const told = async (userId: string) =>
  (await notificationsOf(h.db, userId)).map((n) => (n.payload as { event: string }).event);

describe("who is told when an invitee changes a meeting", () => {
  it.each([
    ["moves", move, "rescheduled"],
    ["cancels", cancel, "cancelled"],
  ] as const)("tells the host and the assignee once each when they %s it", async (_n, act, event) => {
    const m = await handedOver();

    await act(m);

    expect(await told(m.host.id)).toEqual([event]);
    expect(await told(m.colleague.id)).toEqual([event]);
  });

  it.each([
    ["move", move],
    ["cancellation", cancel],
  ] as const)("tells a host who is the assignee once about a %s", async (_name, act) => {
    const m = await bookedMeeting(h.db, meeting);

    await act(m);

    expect(await told(m.host.id)).toHaveLength(1);
  });

  it("tells only the host about a new booking", async () => {
    const m = await handedOver();
    const activity = { ...m.activity, assigneeId: m.colleague.id };

    await afterBooked(h.db, { booking: m.booking, activity, created: true });

    expect(await told(m.host.id)).toEqual(["booked"]);
    expect(await told(m.colleague.id)).toEqual([]);
  });

  it("names the deal only to the one who can see it", async () => {
    const m = await handedOver();
    const dealId = await seedDeal(h.db);
    await h.db
      .update(deals)
      .set({ visibilityLevel: "owner", ownerId: m.colleague.id })
      .where(eq(deals.id, dealId));
    await h.db.update(activities).set({ dealId }).where(eq(activities.id, m.activity.id));

    await move(m);

    expect(await notificationsOf(h.db, m.host.id)).toMatchObject([{ entityId: null }]);
    expect(await notificationsOf(h.db, m.colleague.id)).toMatchObject([{ entityId: dealId }]);
  });
});
