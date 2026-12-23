import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, activityTypes, deals, organizations, persons } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import { completeActivity } from "./repo";

let ctx: Awaited<ReturnType<typeof makeTestDb>>;
beforeAll(async () => {
  ctx = await makeTestDb();
});
afterAll(async () => {
  await ctx.close();
});

const signal = new AbortController().signal;

async function seedActor(): Promise<PermSetUser> {
  const user = await seedUser(ctx.db);
  return {
    id: user.id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
  };
}

async function seedDeal(ownerId: string): Promise<string> {
  const pipe = await seedPipelineWithStages(ctx.db, ["Lead"]);
  const [deal] = await ctx.db
    .insert(deals)
    .values({
      title: "Owned deal",
      pipelineId: pipe.pipeline.id,
      stageId: pipe.stages[0]!.id,
      ownerId,
      visibilityLevel: "all",
    })
    .returning();
  return deal!.id;
}

async function seedPerson(ownerId: string): Promise<string> {
  const [person] = await ctx.db
    .insert(persons)
    .values({ name: "Owned person", ownerId, visibilityLevel: "all" })
    .returning();
  return person!.id;
}

async function seedOrg(ownerId: string): Promise<string> {
  const [org] = await ctx.db
    .insert(organizations)
    .values({ name: "Owned org", ownerId, visibilityLevel: "all" })
    .returning();
  return org!.id;
}

async function seedOverdueActivity(
  creatorId: string,
  links: { dealId?: string; personId?: string; orgId?: string },
): Promise<string> {
  const [type] = await ctx.db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
  const [activity] = await ctx.db
    .insert(activities)
    .values({
      typeId: type!.id,
      subject: "Overdue call",
      dueAt: new Date("2026-01-05T10:00:00.000Z"),
      ownerId: creatorId,
      assigneeId: creatorId,
      ...links,
    })
    .returning();
  return activity!.id;
}

describe("completeActivity on an activity created by and assigned to someone else", () => {
  it("lets the deal owner complete and reopen it", async () => {
    const [dealOwner, creator] = [await seedActor(), await seedActor()];
    const id = await seedOverdueActivity(creator.id, { dealId: await seedDeal(dealOwner.id) });

    expect(await completeActivity(ctx.db, dealOwner, id, true, signal)).toMatchObject({
      ok: true,
      value: { done: true, assigneeId: creator.id },
    });
    expect(await completeActivity(ctx.db, dealOwner, id, false, signal)).toMatchObject({
      ok: true,
      value: { done: false, doneAt: null },
    });
  });

  it("lets the person owner complete it when no deal is linked", async () => {
    const [personOwner, creator] = [await seedActor(), await seedActor()];
    const id = await seedOverdueActivity(creator.id, {
      personId: await seedPerson(personOwner.id),
    });

    expect(await completeActivity(ctx.db, personOwner, id, true, signal)).toMatchObject({
      ok: true,
      value: { done: true },
    });
  });

  it("lets the organization owner complete it when no deal or person is linked", async () => {
    const [orgOwner, creator] = [await seedActor(), await seedActor()];
    const id = await seedOverdueActivity(creator.id, { orgId: await seedOrg(orgOwner.id) });

    expect(await completeActivity(ctx.db, orgOwner, id, true, signal)).toMatchObject({
      ok: true,
      value: { done: true },
    });
  });

  it("refuses the person owner when the activity belongs to another user's deal", async () => {
    const [dealOwner, personOwner, creator] = [
      await seedActor(),
      await seedActor(),
      await seedActor(),
    ];
    const id = await seedOverdueActivity(creator.id, {
      dealId: await seedDeal(dealOwner.id),
      personId: await seedPerson(personOwner.id),
    });

    expect(await completeActivity(ctx.db, personOwner, id, true, signal)).toMatchObject({
      ok: false,
      error: {
        id: ERROR_IDS.PERM_DENIED,
        denial: { kind: "reason", reason: "activity_completer" },
      },
    });
  });

  it("refuses a user who can see the deal but does not own it", async () => {
    const [dealOwner, viewer, creator] = [await seedActor(), await seedActor(), await seedActor()];
    const id = await seedOverdueActivity(creator.id, { dealId: await seedDeal(dealOwner.id) });

    expect(await completeActivity(ctx.db, viewer, id, true, signal)).toMatchObject({
      ok: false,
      error: {
        id: ERROR_IDS.PERM_DENIED,
        denial: { kind: "reason", reason: "activity_completer" },
      },
    });
  });
});
