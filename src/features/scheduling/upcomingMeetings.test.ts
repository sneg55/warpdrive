import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { activities, schedulingBookings } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import { actorFor, signal, typeId } from "./linkFixtures.test-helpers";
import { bookedMeeting, markSynced } from "./manageFixtures.test-helpers";
import { upcomingMeetingsAmong } from "./upcomingMeetings";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});

const HOUR_MS = 3_600_000;

const setActivity = (id: string, patch: Partial<typeof activities.$inferInsert>) =>
  h.db.update(activities).set(patch).where(eq(activities.id, id));

async function madeFor(userId: string) {
  const m = await bookedMeeting(h.db, meeting);
  await setActivity(m.activity.id, { assigneeId: userId });
  return m;
}

const among = (userId: string, ids: string[]) =>
  upcomingMeetingsAmong(h.db, actorFor(userId, []), ids, signal);

it("tells who booked each upcoming meeting and whether the invite went out", async () => {
  const user = await seedUser(h.db);
  const sent = await madeFor(user.id);
  const pending = await madeFor(user.id);
  const unasked = await madeFor(user.id);
  await markSynced(h.db, sent.booking.id);

  const found = await among(user.id, [sent.activity.id, pending.activity.id]);

  expect(found).toHaveLength(2);
  expect(found).toEqual(
    expect.arrayContaining([
      { inviteeName: "Jane Doe", invite: "sent" },
      { inviteeName: "Jane Doe", invite: "sending" },
    ]),
  );
  expect(await among(user.id, [unasked.activity.id])).toHaveLength(1);
});

it("leaves out meetings that are over, cancelled or deleted, and plain activities", async () => {
  const user = await seedUser(h.db);
  const over = await madeFor(user.id);
  await setActivity(over.activity.id, { dueAt: new Date(Date.now() - HOUR_MS), endAt: null });
  const cancelled = await madeFor(user.id);
  await h.db
    .update(schedulingBookings)
    .set({ status: "cancelled", cancelledBy: "invitee" })
    .where(eq(schedulingBookings.id, cancelled.booking.id));
  const deleted = await madeFor(user.id);
  await setActivity(deleted.activity.id, { deletedAt: new Date() });
  const [plain] = await h.db
    .insert(activities)
    .values({ typeId: meeting, subject: "Own", ownerId: user.id, assigneeId: user.id })
    .returning();

  const ids = [over, cancelled, deleted].map((m) => m.activity.id);
  expect(await among(user.id, [...ids, plain?.id ?? ""])).toEqual([]);
});

it("says nothing about a meeting the asker cannot see", async () => {
  const user = await seedUser(h.db);
  const stranger = await seedUser(h.db);
  const m = await madeFor(user.id);

  expect(await among(stranger.id, [m.activity.id])).toEqual([]);
});
