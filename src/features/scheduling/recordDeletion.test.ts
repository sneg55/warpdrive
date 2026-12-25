import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, schedulingBookings } from "@/db/schema";
import { deleteActivity } from "@/features/activities/activityDelete";
import { calendarRange } from "@/features/activities/calendar";
import { getActivityForEdit } from "@/features/activities/getForEdit";
import { deleteDeal as deleteDealFromWorkspace } from "@/features/deal-workspace/deleteDeal";
import { makeTestDb, type TestDb } from "@/test/db";
import { at, startBoss } from "./bookingFixtures.test-helpers";
import { bookingForActivity } from "./bookingForActivity";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { jobCount, rows } from "./manageFixtures.test-helpers";
import {
  deletions,
  keepOnlyParent,
  type MeetingOnRecords,
  meetingOnRecords,
} from "./recordDeletion.test-helpers";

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

async function readable(m: MeetingOnRecords) {
  const range = { from: new Date(at("00:00")), to: new Date(at("23:59")) };
  const shown = await calendarRange(h.db, m.actor, range, signal);
  const opened = await getActivityForEdit(h.db, m.actor, m.activity.id, signal);
  const booking = await bookingForActivity(h.db, m.actor, m.activity.id, signal);
  return {
    onCalendar: shown.some((a) => a.id === m.activity.id),
    opens: opened.ok,
    showsInvitee: booking?.inviteeName === "Jane Doe",
  };
}

const EVERYWHERE = { onCalendar: true, opens: true, showsInvitee: true };

describe("deleting a record with a booked meeting", () => {
  it.each(Object.entries(deletions))("keeps the meeting after deleting %s", async (_name, how) => {
    const m = await meetingOnRecords(h.db, meeting);
    await keepOnlyParent(h.db, m.activity.id, how.kind);
    const before = await rows(h.db, m.booking.id);

    expect(await how.run(h.db, m)).toMatchObject({ ok: true });

    const after = await rows(h.db, m.booking.id);
    expect(after.booking).toEqual(before.booking);
    expect(after.activity).toMatchObject({ dealId: null, personId: null, orgId: null });
    expect(await jobCount(h.db, m.booking.id)).toBe(1);
    expect(await readable(m)).toEqual(EVERYWHERE);
    expect(await deleteActivity(h.db, m.actor, m.activity.id, signal)).toMatchObject({ ok: true });
    expect((await rows(h.db, m.booking.id)).booking.status).toBe("cancelled");
    expect(await jobCount(h.db, m.booking.id)).toBe(2);
  });

  it("falls back to the next record each time one is deleted", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const parents = async () => {
      const { dealId, personId, orgId } = (await rows(h.db, m.booking.id)).activity;
      return { dealId, personId, orgId };
    };
    const { dealId, personId, orgId } = m;
    expect(await parents()).toEqual({ dealId, personId, orgId });

    await deletions["a deal"].run(h.db, m);
    expect(await parents()).toEqual({ dealId: null, personId, orgId });
    expect(await readable(m)).toEqual(EVERYWHERE);

    await deletions["a person"].run(h.db, m);
    expect(await parents()).toEqual({ dealId: null, personId: null, orgId });
    expect(await readable(m)).toEqual(EVERYWHERE);
  });

  it("stays reachable when the person goes first and the deal after", async () => {
    const m = await meetingOnRecords(h.db, meeting);

    for (const name of ["a person", "an organization", "a deal"] as const) {
      expect(await deletions[name].run(h.db, m)).toMatchObject({ ok: true });
      expect(await readable(m)).toEqual(EVERYWHERE);
    }
  });

  it("leaves ordinary activities and cancelled meetings on the deal", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const cancelled = await m.bookAt("12:00");
    await h.db
      .update(schedulingBookings)
      .set({ status: "cancelled" })
      .where(eq(schedulingBookings.id, cancelled.booking.id));
    const [call] = await h.db
      .insert(activities)
      .values({
        typeId: meeting,
        subject: "Call",
        ownerId: m.host.id,
        assigneeId: m.host.id,
        dealId: m.dealId,
      })
      .returning();

    await deletions["a deal"].run(h.db, m);

    const stored = async (id: string) =>
      (await h.db.select().from(activities).where(eq(activities.id, id)))[0]?.dealId;
    expect(await stored(call?.id ?? "")).toBe(m.dealId);
    expect(await stored(cancelled.activity.id)).toBe(m.dealId);
  });

  it("changes nothing when the deal could not be deleted", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const stale = { dealId: m.dealId, expectedUpdatedAt: "2020-01-01T00:00:00.000Z" };

    const r = await deleteDealFromWorkspace(h.db, m.actor, stale, signal);

    expect(r).toMatchObject({ ok: false, error: { id: ERROR_IDS.DEAL_PRECONDITION } });
    expect((await rows(h.db, m.booking.id)).activity.dealId).toBe(m.dealId);
  });
});
