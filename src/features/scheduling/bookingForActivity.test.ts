import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, schedulingBookings } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { listActivitiesForEntity } from "@/features/activities/forEntity";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb, type TestDb } from "@/test/db";
import { bookingForActivity } from "./bookingForActivity";
import { queueGoogleChange } from "./google/enqueue";
import { actorFor, signal, typeId } from "./linkFixtures.test-helpers";
import { bookedMeeting, seedDeal } from "./manageFixtures.test-helpers";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
}, 60_000);
afterAll(async () => {
  await h.close();
});

const setBooking = (id: string, patch: Partial<typeof schedulingBookings.$inferInsert>) =>
  h.db.update(schedulingBookings).set(patch).where(eq(schedulingBookings.id, id));

const setActivity = (id: string, patch: Partial<typeof activities.$inferInsert>) =>
  h.db.update(activities).set(patch).where(eq(activities.id, id));

async function made(dealId?: string) {
  const m = await bookedMeeting(h.db, meeting, {}, { dealId });
  const read = (userId = m.host.id) =>
    bookingForActivity(h.db, actorFor(userId, []), m.activity.id, signal);
  return { ...m, read };
}

describe("the booking on an activity", () => {
  it("says who booked and that the invite is on its way", async () => {
    const { host, read } = await made();

    expect(await read()).toEqual({
      inviteeName: "Jane Doe",
      inviteeEmail: "jane@example.com",
      hostName: host.name,
      hostIsAssignee: true,
      invite: "sending",
      reason: null,
      revision: 0,
      canResend: true,
      isOver: false,
      answers: [],
      videoUrl: null,
    });
  });

  it("says the invite went out without a Meet link when Google refused one", async () => {
    const { booking, read } = await made();
    await setBooking(booking.id, {
      googleStatus: "synced",
      googleErrorId: ERROR_IDS.SCHED_MEET_REFUSED,
    });

    expect(await read()).toMatchObject({
      invite: "sent",
      reason: ERROR_IDS.SCHED_MEET_REFUSED,
    });
  });

  it("gives no old reason once the invite was sent", async () => {
    const { booking, read } = await made();
    await setBooking(booking.id, {
      googleStatus: "synced",
      googleErrorId: ERROR_IDS.SCHED_CALENDAR_DENIED,
    });

    expect(await read()).toMatchObject({ invite: "sent", reason: null });
  });

  it("gives the reason when the invite was not sent", async () => {
    const { booking, read } = await made();
    await setBooking(booking.id, {
      googleStatus: "failed",
      googleErrorId: ERROR_IDS.SCHED_CALENDAR_DENIED,
    });

    expect(await read()).toMatchObject({
      invite: "not_sent",
      reason: ERROR_IDS.SCHED_CALENDAR_DENIED,
    });
  });

  it("gives no reason when the stored one is unknown", async () => {
    const { booking, read } = await made();
    await setBooking(booking.id, { googleStatus: "failed", googleErrorId: "E_OLD" });

    expect(await read()).toMatchObject({ invite: "not_sent", reason: null });
  });

  it("still names the host after the activity is reassigned", async () => {
    const { host, activity, read } = await made();
    const other = await seedUser(h.db);
    await setActivity(activity.id, { assigneeId: other.id });

    expect(await read(other.id)).toMatchObject({ hostName: host.name, hostIsAssignee: false });
  });

  it("is shown to anyone who can see the activity", async () => {
    const { read } = await made(await seedDeal(h.db));
    const colleague = await seedUser(h.db);

    expect(await read(colleague.id)).toMatchObject({ inviteeName: "Jane Doe" });
  });

  it("is hidden from someone who cannot see the activity", async () => {
    const { read } = await made();
    const stranger = await seedUser(h.db);

    expect(await read(stranger.id)).toBeNull();
  });

  it("is gone once the booking is cancelled", async () => {
    const { booking, read } = await made();
    await setBooking(booking.id, { status: "cancelled", cancelledBy: "invitee" });

    expect(await read()).toBeNull();
  });

  it("is gone once the activity is deleted", async () => {
    const { activity, read } = await made();
    await setActivity(activity.id, { deletedAt: new Date() });

    expect(await read()).toBeNull();
  });

  it("is absent on an activity nobody booked", async () => {
    const user = await seedUser(h.db);
    const [plain] = await h.db
      .insert(activities)
      .values({ typeId: meeting, subject: "Own", ownerId: user.id, assigneeId: user.id })
      .returning();

    expect(
      await bookingForActivity(h.db, actorFor(user.id, []), plain?.id ?? "", signal),
    ).toBeNull();
  });
});

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

describe.each(["single", "history"] as const)("what a booking allows, from the %s read", (from) => {
  async function dealMeeting(
    patch: Partial<typeof activities.$inferInsert> = { subject: "Intro call" },
  ) {
    const dealId = await seedDeal(h.db);
    const m = await made(dealId);
    await setActivity(m.activity.id, patch);
    const seenBy = async (actor: PermSetUser) => {
      if (from === "single") return bookingForActivity(h.db, actor, m.activity.id, signal);
      const [listed] = await listActivitiesForEntity(h.db, actor, "deal", dealId, signal);
      return listed?.booking;
    };
    return { ...m, seenBy, seenByHost: () => seenBy(actorFor(m.host.id, [])) };
  }

  it("lets the assignee, and a colleague who may edit, send the invite again", async () => {
    const { seenBy, seenByHost } = await dealMeeting();
    const editor = actorFor((await seedUser(h.db)).id, ["activity.edit_any"]);

    expect(await seenByHost()).toMatchObject({ canResend: true });
    expect(await seenBy(editor)).toMatchObject({ canResend: true });
  });

  it("does not let a colleague who may not edit send it", async () => {
    const { seenBy } = await dealMeeting();
    const colleague = actorFor((await seedUser(h.db)).id, []);

    expect(await seenBy(colleague)).toMatchObject({ inviteeName: "Jane Doe", canResend: false });
  });

  it("does not let anyone send it once the meeting has started", async () => {
    const { seenByHost } = await dealMeeting({ dueAt: minutesFromNow(-10) });

    expect(await seenByHost()).toMatchObject({ canResend: false, isOver: false });
  });

  it.each([
    ["its length has passed", { durationMinutes: 30 }, true],
    ["the length it was booked with has passed", { durationMinutes: null }, true],
    ["a longer length has not passed", { durationMinutes: 90 }, false],
    ["an added end has not passed", { durationMinutes: 30, endAt: minutesFromNow(20) }, false],
  ])("tells whether an earlier meeting is over when %s", async (_, length, isOver) => {
    const { seenByHost } = await dealMeeting({ dueAt: minutesFromNow(-60), ...length });

    expect(await seenByHost()).toMatchObject({ canResend: false, isOver });
  });

  it("answers for a booked activity that has lost its time", async () => {
    const { activity, host } = await dealMeeting({ dueAt: null });

    expect(
      await bookingForActivity(h.db, actorFor(host.id, []), activity.id, signal),
    ).toMatchObject({ canResend: false, isOver: false });
  });

  it("has a new revision after each queued change", async () => {
    const { booking, seenByHost } = await dealMeeting();
    const before = await seenByHost();
    await queueGoogleChange(h.db, booking.id, signal);

    expect((await seenByHost())?.revision).toBe((before?.revision ?? 0) + 1);
  });
});

describe("the bookings in a deal's history", () => {
  it("come with the activities, and only active ones", async () => {
    const dealId = await seedDeal(h.db);
    const active = await made(dealId);
    const cancelled = await made(dealId);
    await setBooking(cancelled.booking.id, { status: "cancelled", cancelledBy: "invitee" });
    const [plain] = await h.db
      .insert(activities)
      .values({
        typeId: meeting,
        subject: "Own",
        ownerId: active.host.id,
        assigneeId: active.host.id,
        dueAt: new Date(),
        dealId,
      })
      .returning();

    const listed = await listActivitiesForEntity(
      h.db,
      actorFor(active.host.id, []),
      "deal",
      dealId,
      signal,
    );
    const bookings = new Map(listed.map((a) => [a.id, a.booking]));

    expect(bookings.size).toBe(3);
    expect(await active.read()).toEqual({
      ...bookings.get(active.activity.id),
      answers: [],
      videoUrl: null,
    });
    expect(bookings.get(cancelled.activity.id)).toBeNull();
    expect(bookings.get(plain?.id ?? "")).toBeNull();
  });
});
