import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { REGULAR_DEFAULT_FLAGS } from "@/constants/permissionFlags";
import { activities, permissionSets, schedulingBookings } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { deleteActivity } from "@/features/activities/activityDelete";
import { updateActivity } from "@/features/activities/activityUpdate";
import type { PermSetUser } from "@/features/permissions/effective";
import { hydrateActor } from "@/server/hydrateActor";
import { makeTestDb, type TestDb } from "@/test/db";
import { book } from "./book";
import {
  bookingRequest,
  fakeDeps,
  seedHost,
  seedLink,
  seedShare,
  startBoss,
} from "./bookingFixtures.test-helpers";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { recordFixtures } from "./recordFixtures.test-helpers";

let h: TestDb;
let queue: Awaited<ReturnType<typeof startBoss>>;
let make: Awaited<ReturnType<typeof recordFixtures>>;
let activityTypeId: string;

beforeAll(async () => {
  h = await makeTestDb();
  queue = await startBoss(h.url);
  make = await recordFixtures(h.db);
  activityTypeId = await typeId(h.db);
});
afterAll(async () => {
  await queue.stop();
  await h.close();
});

async function actorOf(userId: string) {
  const actor = await hydrateActor(h.db, userId, signal);
  if (actor === null) throw new AppError(ERROR_IDS.USER_NOT_FOUND, "actor not loaded");
  return actor;
}

async function regularColleague() {
  const [set] = await h.db
    .insert(permissionSets)
    .values({ name: randomUUID(), flags: REGULAR_DEFAULT_FLAGS })
    .returning();
  return actorOf((await seedUser(h.db, { permissionSetId: set?.id ?? null })).id);
}

async function bookedMeeting(place: "someone else's deal" | "no record") {
  const host = await actorOf((await seedHost(h.db, REGULAR_DEFAULT_FLAGS)).id);
  const { link, share } = await seedLink(h.db, { ownerId: host.id, activityTypeId });
  const onDeal = place === "someone else's deal";
  const shared = onDeal
    ? await seedShare(h.db, link.id, { dealId: await make.deal(make.stranger) })
    : share;
  const booked = await book(h.db, fakeDeps().deps, shared.token, bookingRequest(), signal);
  if (!booked.ok) throw booked.error;
  const { booking, activity } = booked.value;
  expect(activity.dealId !== null).toBe(onDeal);
  await queue.boss.deleteAllJobs();

  const change = (patch: Partial<typeof activities.$inferInsert>) =>
    h.db.update(activities).set(patch).where(eq(activities.id, activity.id));
  const deleteAs = (actor: PermSetUser) => deleteActivity(h.db, actor, activity.id, signal);
  const state = async () => {
    const [stored] = await h.db
      .select()
      .from(schedulingBookings)
      .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
      .where(eq(schedulingBookings.id, booking.id));
    return {
      deleted: stored?.activities.deletedAt !== null,
      status: stored?.scheduling_bookings.status,
      cancelledBy: stored?.scheduling_bookings.cancelledBy,
      jobs: (await queue.queued(booking.id)).length,
    };
  };
  return { host, id: activity.id, bookingId: booking.id, change, deleteAs, state };
}

const PLACES = ["someone else's deal", "no record"] as const;
const UNTOUCHED = { deleted: false, status: "booked", cancelledBy: null, jobs: 0 };
const CANCELLED = { deleted: true, status: "cancelled", cancelledBy: "owner", jobs: 1 };
const REFUSED = { ok: false, error: { id: ERROR_IDS.PERM_DENIED } };
const NOT_FOUND = { ok: false, error: { id: ERROR_IDS.ACTIVITY_NOT_FOUND } };

describe("a link's owner on the default Regular permissions", () => {
  it.each(PLACES)("cancels a meeting on %s", async (place) => {
    const m = await bookedMeeting(place);

    expect(await m.deleteAs(m.host)).toMatchObject({ ok: true });

    expect(await m.state()).toEqual(CANCELLED);
  });

  it("cancels, but cannot edit, a meeting on a deal that a colleague now has", async () => {
    const m = await bookedMeeting("someone else's deal");
    await m.change({ assigneeId: (await regularColleague()).id });

    const edit = { id: m.id, location: "Room 1" };
    expect(await updateActivity(h.db, m.host, edit, signal)).toMatchObject(REFUSED);
    expect(await m.state()).toEqual(UNTOUCHED);

    expect(await m.deleteAs(m.host)).toMatchObject({ ok: true });
    expect(await m.state()).toEqual(CANCELLED);
  });

  it("cannot delete an ordinary activity that is assigned to them", async () => {
    const host = await regularColleague();
    const [ordinary] = await h.db
      .insert(activities)
      .values({
        subject: "Call",
        typeId: activityTypeId,
        ownerId: host.id,
        assigneeId: host.id,
        dealId: await make.deal(make.stranger),
      })
      .returning();

    expect(await deleteActivity(h.db, host, ordinary?.id ?? "", signal)).toMatchObject(REFUSED);
  });

  it("cannot delete the activity once its booking is cancelled", async () => {
    const m = await bookedMeeting("someone else's deal");
    const cancelled = { status: "cancelled", cancelledBy: "invitee" } as const;
    await h.db
      .update(schedulingBookings)
      .set(cancelled)
      .where(eq(schedulingBookings.id, m.bookingId));

    expect(await m.deleteAs(m.host)).toMatchObject(REFUSED);

    expect(await m.state()).toEqual({ ...UNTOUCHED, ...cancelled });
  });

  it("cannot cancel a meeting that they no longer see", async () => {
    const onHiddenDeal = await bookedMeeting("someone else's deal");
    const dealId = await make.deal(make.stranger, make.hidden);
    await onHiddenDeal.change({ dealId, assigneeId: make.stranger });
    const handedOn = await bookedMeeting("no record");
    await handedOn.change({ assigneeId: make.stranger });

    expect(await onHiddenDeal.deleteAs(onHiddenDeal.host)).toMatchObject(NOT_FOUND);
    expect(await handedOn.deleteAs(handedOn.host)).toMatchObject(NOT_FOUND);

    expect(await onHiddenDeal.state()).toEqual(UNTOUCHED);
    expect(await handedOn.state()).toEqual(UNTOUCHED);
  });

  it("cannot cancel once their account is switched off", async () => {
    const m = await bookedMeeting("someone else's deal");

    expect(await m.deleteAs({ ...m.host, isActive: false })).toMatchObject({ ok: false });

    expect(await m.state()).toEqual(UNTOUCHED);
  });
});

describe("anybody else on the default Regular permissions", () => {
  it("cannot cancel a meeting they can see", async () => {
    const m = await bookedMeeting("someone else's deal");

    expect(await m.deleteAs(await regularColleague())).toMatchObject(REFUSED);

    expect(await m.state()).toEqual(UNTOUCHED);
  });

  it.each(PLACES)("cannot cancel a meeting on %s that was handed to them", async (place) => {
    const m = await bookedMeeting(place);
    const assignee = await regularColleague();
    await m.change({ assigneeId: assignee.id });

    expect(await m.deleteAs(assignee)).toMatchObject(REFUSED);

    expect(await m.state()).toEqual(UNTOUCHED);
  });
});
