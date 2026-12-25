import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, deals } from "@/db/schema";
import { recomputeDealActivityDates } from "@/features/activities/nextActivity";
import { mergeOrgs, mergePersons } from "@/features/contacts/merge";
import { mergeDeals } from "@/features/deal-workspace/mergeDeals";
import { deleteDeal } from "@/features/deals/deleteDeal";
import type { PermSetUser } from "@/features/permissions/effective";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { makeTestDb, type TestDb } from "@/test/db";
import { someoneWaitsForALock } from "@/test/lockWaits";
import { signal, typeId } from "./linkFixtures.test-helpers";
import { type MeetingOnRecords, meetingOnRecords } from "./recordDeletion.test-helpers";
import { recordFixtures } from "./recordFixtures.test-helpers";

let h: TestDb;
let meeting: string;

beforeAll(async () => {
  h = await makeTestDb();
  meeting = await typeId(h.db);
});
afterAll(async () => {
  await h.close();
});

const LAST_ID = "ffffffff-ffff-4fff-8fff-ffffffffffff";
const FIRST_ID = "00000000-0000-4000-8000-000000000001";

const adminLike = (m: MeetingOnRecords): PermSetUser => ({ ...m.actor, type: "admin" });
const lock = (tx: DbOrTx, id: string) =>
  tx.select().from(activities).where(eq(activities.id, id)).for("update");

async function versionOf(dealId: string): Promise<string> {
  const [deal] = await h.db.select().from(deals).where(eq(deals.id, dealId));
  return deal?.updatedAt.toISOString() ?? "";
}

async function mergeIntoAnotherDeal(m: MeetingOnRecords) {
  const make = await recordFixtures(h.db);
  const targetDealId = await make.deal(m.host.id);
  const input = {
    targetDealId,
    sourceDealId: m.dealId,
    expectedTargetUpdatedAt: await versionOf(targetDealId),
    expectedSourceUpdatedAt: await versionOf(m.dealId),
  };
  return { targetDealId, merge: () => mergeDeals(h.db, adminLike(m), input, signal) };
}

describe("merging a deal whose meeting someone else holds", () => {
  it("lets a deletion of the same deal finish, then reports the deal as changed", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const { merge } = await mergeIntoAnotherDeal(m);

    const { merging, deleted } = await h.db.transaction(async (tx) => {
      await lock(tx, m.activity.id);
      const started = merge();
      await someoneWaitsForALock(h.pool);
      return { merging: started, deleted: await deleteDeal(tx, m.actor, m.dealId, signal) };
    });

    expect(deleted).toMatchObject({ ok: true });
    expect(await merging).toMatchObject({ ok: false, error: { id: ERROR_IDS.DEAL_PRECONDITION } });
  });

  it("lets an edit of the meeting finish, then moves the meeting", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const { merge, targetDealId } = await mergeIntoAnotherDeal(m);

    const { merging } = await h.db.transaction(async (tx) => {
      await lock(tx, m.activity.id);
      const started = merge();
      await someoneWaitsForALock(h.pool);
      await recomputeDealActivityDates(tx, m.dealId, signal);
      return { merging: started };
    });

    expect(await merging).toMatchObject({ ok: true });
    const [moved] = await h.db.select().from(activities).where(eq(activities.id, m.activity.id));
    expect(moved?.dealId).toBe(targetDealId);
  });
});

describe("merging an organization whose meeting someone else holds", () => {
  it("lets an edit of the meeting finish, then moves the meeting", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const survivorId = await (await recordFixtures(h.db)).org(m.host.id);
    const args = { survivorId, mergedId: m.orgId, fieldChoices: { name: "Acme" } };

    const { merging } = await h.db.transaction(async (tx) => {
      await lock(tx, m.activity.id);
      const started = mergeOrgs(h.db, adminLike(m), args, signal);
      await someoneWaitsForALock(h.pool);
      await recomputeDealActivityDates(tx, m.dealId, signal);
      return { merging: started };
    });

    expect(await merging).toMatchObject({ ok: true });
    const [moved] = await h.db.select().from(activities).where(eq(activities.id, m.activity.id));
    expect(moved?.orgId).toBe(survivorId);
  });
});

describe("merging a person with several activities", () => {
  it("takes them in the order a deletion does", async () => {
    const m = await meetingOnRecords(h.db, meeting);
    const make = await recordFixtures(h.db);
    const survivorId = await make.withEmail("ann@example.com", m.host.id);
    const mergedId = await make.withEmail("bob@example.com", m.host.id);
    for (const id of [LAST_ID, FIRST_ID]) {
      const people = { ownerId: m.host.id, assigneeId: m.host.id, personId: mergedId };
      await h.db.insert(activities).values({ id, typeId: meeting, subject: "s", ...people });
    }
    const args = { survivorId, mergedId, fieldChoices: {} };

    const { merging } = await h.db.transaction(async (tx) => {
      await lock(tx, FIRST_ID);
      const started = mergePersons(h.db, adminLike(m), args, signal);
      await someoneWaitsForALock(h.pool);
      await lock(tx, LAST_ID);
      return { merging: started };
    });

    expect(await merging).toMatchObject({ ok: true });
    const moved = await h.db
      .select()
      .from(activities)
      .where(inArray(activities.id, [LAST_ID, FIRST_ID]));
    expect(moved.map((activity) => activity.personId)).toEqual([survivorId, survivorId]);
  });
});
