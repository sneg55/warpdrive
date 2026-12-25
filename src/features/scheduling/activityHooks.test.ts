import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import {
  PGBOSS_QUEUE_ACTIVITY_REMINDER,
  PGBOSS_QUEUE_SCHEDULING_GOOGLE,
} from "@/constants/jobNames";
import { activities, schedulingBookings } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { deleteActivity } from "@/features/activities/activityDelete";
import { updateActivity } from "@/features/activities/activityUpdate";
import type { ActivityUpdateInput } from "@/features/activities/schemas";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { bookedMeeting, jobCount, markSynced, rows, seedDeal } from "./manageFixtures.test-helpers";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let meeting: string;
let call: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  await queue.boss.createQueue(PGBOSS_QUEUE_ACTIVITY_REMINDER);
  meeting = await typeId(h.db);
  call = await typeId(h.db, "call");
});
afterAll(async () => {
  await queue.stop();
  await h.close();
});

const admin = (id: string): PermSetUser => ({
  id,
  type: "admin",
  isActive: true,
  groupIds: new Set(),
  flags: new Set(),
});

async function made() {
  const m = await bookedMeeting(h.db, meeting);
  await markSynced(h.db, m.booking.id);
  const actor = admin(m.host.id);
  const edit = (patch: Omit<ActivityUpdateInput, "id">) =>
    updateActivity(h.db, actor, { id: m.activity.id, ...patch }, signal);
  return { ...m, actor, edit };
}

describe("an owner editing a booked meeting", () => {
  it.each([
    ["start", { dueAt: at("14:00") }],
    ["end", { endAt: at("11:45") }],
    ["duration", { durationMinutes: 45 }],
    ["location", { location: "Room 9" }],
    ["video URL", { videoCallUrl: "https://zoom.us/j/9" }],
  ])("queues one job when the %s changes", async (_name, patch) => {
    const { booking, edit } = await made();

    expect(await edit(patch)).toMatchObject({ ok: true });

    expect(await jobCount(h.db, booking.id)).toBe(2);
    expect((await rows(h.db, booking.id)).booking).toMatchObject({
      status: "booked",
      googleStatus: "pending",
      googleErrorId: null,
    });
  });

  it("queues nothing for edits Google does not show", async () => {
    const { booking, edit } = await made();
    const other = await seedUser(h.db);
    const dealId = await seedDeal(h.db);
    const unchanged = { dueAt: at("10:00"), durationMinutes: 30, location: null, endAt: null };

    for (const patch of [
      { subject: "Renamed" },
      { note: "<p>Bring slides</p>" },
      { typeId: call },
      { assigneeId: other.id },
      { dealId },
      unchanged,
    ]) {
      expect(await edit(patch)).toMatchObject({ ok: true });
    }

    expect(await jobCount(h.db, booking.id)).toBe(1);
    expect((await rows(h.db, booking.id)).booking.googleStatus).toBe("synced");
  });

  it.each([
    ["clearing the time", { dueAt: null }],
    ["making it all-day", { allDay: true }],
    ["moving it to an all-day date", { dueAt: at("00:00"), allDay: true }],
  ])("refuses %s and changes nothing", async (_name, patch) => {
    const { booking, edit } = await made();
    const stored = await rows(h.db, booking.id);

    const r = await edit({ ...patch, subject: "Renamed" });

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.ACTIVITY_BOOKED_NEEDS_TIME } });
    expect(await rows(h.db, booking.id)).toEqual(stored);
    expect(await jobCount(h.db, booking.id)).toBe(1);
  });

  it("marks the booking cancelled by the owner on delete", async () => {
    const { booking, activity, actor } = await made();

    expect(await deleteActivity(h.db, actor, activity.id, signal)).toMatchObject({ ok: true });

    expect((await rows(h.db, booking.id)).booking).toMatchObject({
      status: "cancelled",
      cancelledBy: "owner",
      googleStatus: "pending",
    });
    expect(await jobCount(h.db, booking.id)).toBe(2);
  });

  it("leaves a cancelled booking alone", async () => {
    const { booking, activity, actor, edit } = await made();
    await h.db
      .update(schedulingBookings)
      .set({ status: "cancelled", cancelledBy: "invitee" })
      .where(eq(schedulingBookings.id, booking.id));

    expect(await edit({ dueAt: null })).toMatchObject({ ok: true });
    expect(await deleteActivity(h.db, actor, activity.id, signal)).toMatchObject({ ok: true });

    expect((await rows(h.db, booking.id)).booking.cancelledBy).toBe("invitee");
    expect(await jobCount(h.db, booking.id)).toBe(1);
  });

  it("queues nothing for an activity without a booking", async () => {
    const host = await seedUser(h.db);
    const actor = admin(host.id);
    const [plain] = await h.db
      .insert(activities)
      .values({
        typeId: meeting,
        subject: "m",
        ownerId: host.id,
        assigneeId: host.id,
        dueAt: new Date(at("10:00")),
      })
      .returning();
    const id = plain?.id ?? "";
    const jobs = async () => {
      const google = "SELECT 1 FROM pgboss.job WHERE name = $1";
      return (await h.pool.query(google, [PGBOSS_QUEUE_SCHEDULING_GOOGLE])).rowCount;
    };
    const before = await jobs();

    for (const patch of [{ dueAt: at("11:00") }, { dueAt: null }]) {
      expect(await updateActivity(h.db, actor, { id, ...patch }, signal)).toMatchObject({
        ok: true,
      });
    }
    expect(await deleteActivity(h.db, actor, id, signal)).toMatchObject({ ok: true });

    expect(await jobs()).toBe(before);
  });
});
