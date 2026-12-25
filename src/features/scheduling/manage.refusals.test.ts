import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, deals, permissionSets, schedulingLinks, users } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import { at, bookingRequest, startBoss } from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { cancelBooking, loadManagedBooking, rescheduleBooking } from "./manage";
import {
  bookedMeeting,
  jobCount,
  nextActivityAt,
  rows,
  seedDeal,
} from "./manageFixtures.test-helpers";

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

const made = (...args: [Parameters<typeof bookedMeeting>[2]?, { dealId?: string }?]) =>
  bookedMeeting(h.db, meeting, ...args);

type Made = Awaited<ReturnType<typeof made>>;

const move = ({ manageToken, deps }: Made, time = "14:00") =>
  rescheduleBooking(h.db, deps, { manageToken, start: at(time) }, signal);

const cancel = ({ manageToken, deps }: Made) => cancelBooking(h.db, deps, manageToken, signal);

const failed = (id: string) => ({ ok: false, error: { id } });

async function deleteLink(linkId: string) {
  await h.db
    .update(schedulingLinks)
    .set({ deletedAt: new Date() })
    .where(eq(schedulingLinks.id, linkId));
}

describe("cancelBooking", () => {
  it("soft-deletes the activity, recomputes the deal and queues once", async () => {
    const dealId = await seedDeal(h.db);
    const m = await made({}, { dealId });
    expect(await nextActivityAt(h.db, dealId)).toBe(at("10:00"));

    const first = await cancel(m);
    const second = await cancel(m);

    expect(first).toMatchObject({
      ok: true,
      value: {
        changed: true,
        booking: { status: "cancelled", cancelledBy: "invitee", googleStatus: "pending" },
      },
    });
    expect(second).toMatchObject({
      ok: true,
      value: { changed: false, activity: { id: m.activity.id } },
    });
    expect((await rows(h.db, m.booking.id)).activity.deletedAt).not.toBeNull();
    expect(await nextActivityAt(h.db, dealId)).toBeNull();
    expect(await jobCount(h.db, m.booking.id)).toBe(2);
    expect(await move(m)).toMatchObject(failed(ERROR_IDS.SCHED_BOOKING_CANCELLED));
  });

  it("lets a specific link be booked again", async () => {
    const m = await made({ kind: "specific", weeklyHours: null, offeredStarts: [at("10:00")] });

    await cancel(m);
    const again = await book(h.db, m.deps, m.share.token, bookingRequest(), signal);

    expect(again).toMatchObject({ ok: true, value: { created: true } });
  });

  it("cancels a booking whose activity is already deleted", async () => {
    const m = await made();
    const deletedAt = new Date(at("09:00", "07"));
    await h.db.update(activities).set({ deletedAt }).where(eq(activities.id, m.activity.id));

    expect(await move(m)).toMatchObject(failed(ERROR_IDS.SCHED_BOOKING_CANCELLED));
    expect(await cancel(m)).toMatchObject({ ok: true, value: { changed: true } });
    expect((await rows(h.db, m.booking.id)).activity.deletedAt).toEqual(deletedAt);
  });
});

describe("managing a booking", () => {
  it("answers not found for an unknown token", async () => {
    const { deps } = await made();
    const unknown = failed(ERROR_IDS.SCHED_BOOKING_NOT_FOUND);
    const request = { manageToken: "nope", start: at("14:00") };

    expect(await loadManagedBooking(h.db, "nope", signal)).toMatchObject(unknown);
    expect(await rescheduleBooking(h.db, deps, request, signal)).toMatchObject(unknown);
    expect(await cancelBooking(h.db, deps, "nope", signal)).toMatchObject(unknown);
  });

  it.each([["10:00"], ["10:05"]])("refuses both at %s, after the start", async (time) => {
    const m = await made();
    m.clock.now = new Date(at(time));
    const started = failed(ERROR_IDS.SCHED_BOOKING_STARTED);

    expect(await move(m)).toMatchObject(started);
    expect(await cancel(m)).toMatchObject(started);
    expect((await rows(h.db, m.booking.id)).booking.status).toBe("booked");
  });

  it("does not need the host to still see the deal", async () => {
    const dealId = await seedDeal(h.db);
    const m = await made({}, { dealId });
    const other = await seedUser(h.db);
    await h.db
      .update(deals)
      .set({ ownerId: other.id, visibilityLevel: "owner" })
      .where(eq(deals.id, dealId));

    expect(await move(m)).toMatchObject({ ok: true });
    expect(await cancel(m)).toMatchObject({ ok: true, value: { changed: true } });
  });

  it.each([
    ["the link is deleted", (m: Made) => deleteLink(m.link.id), true],
    [
      "the host is deactivated",
      async (m: Made) => {
        await h.db.update(users).set({ isActive: false }).where(eq(users.id, m.host.id));
      },
      false,
    ],
    [
      "the host may no longer create activities",
      async (m: Made) => {
        await h.db
          .update(permissionSets)
          .set({ flags: {} })
          .where(eq(permissionSets.id, m.host.permissionSetId ?? ""));
      },
      true,
    ],
  ])("refuses reschedule but allows cancel when %s", async (_name, change, hasHost) => {
    const m = await made();
    await change(m);

    const loaded = await loadManagedBooking(h.db, m.manageToken, signal);

    expect(loaded).toMatchObject({ ok: true, value: { link: { id: m.link.id } } });
    expect(loaded.ok && loaded.value.host !== null).toBe(hasHost);
    expect(await move(m)).toMatchObject(failed(ERROR_IDS.SCHED_UNAVAILABLE));
    expect(await cancel(m)).toMatchObject({ ok: true, value: { changed: true } });
  });
});
