import { and, eq, isNotNull, or } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { deals, persons, schedulingShares } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { mergePersons } from "@/features/contacts/merge";
import { adminActor } from "@/features/contacts/mergeTestActors";
import { mergeDeals } from "@/features/deal-workspace/mergeDeals";
import { makeTestDb } from "@/test/db";
import { connectCalendar, generalInput, signal, typeId } from "./linkFixtures.test-helpers";
import { createLink } from "./linksRepo";
import { shareLink } from "./sharesRepo";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);
afterAll(async () => {
  await h.close();
});

async function setup() {
  const user = await seedUser(h.db);
  await connectCalendar(h.db, user.id);
  const actor = adminActor(user.id);
  const link = await createLink(h.db, actor, generalInput(await typeId(h.db)), signal);
  if (!link.ok) throw new Error(link.error.id);
  return { actor, linkId: link.value.id };
}

async function recordShareRow(linkId: string) {
  const hasRecord = or(isNotNull(schedulingShares.dealId), isNotNull(schedulingShares.personId));
  const [row] = await h.db
    .select()
    .from(schedulingShares)
    .where(and(eq(schedulingShares.linkId, linkId), hasRecord));
  return row;
}

it("keeps a sent URL working after a person merge", async () => {
  const { actor, linkId } = await setup();
  const [survivor, merged] = await h.db
    .insert(persons)
    .values(
      ["Jane", "J."].map((name) => ({ name, ownerId: actor.id, visibilityLevel: "all" as const })),
    )
    .returning();
  const survivorId = survivor?.id ?? "";
  const mergedId = merged?.id ?? "";
  const sent = await shareLink(h.db, actor, { linkId, dealId: null, personId: mergedId }, signal);
  const before = await recordShareRow(linkId);

  const r = await mergePersons(h.db, actor, { survivorId, mergedId, fieldChoices: {} }, signal);

  expect(r.ok).toBe(true);
  expect(await recordShareRow(linkId)).toMatchObject({
    token: before?.token,
    personId: survivorId,
  });
  expect(
    await shareLink(h.db, actor, { linkId, dealId: null, personId: survivorId }, signal),
  ).toEqual(sent);
});

it("keeps a sent URL working after a deal merge", async () => {
  const { actor, linkId } = await setup();
  const p = await seedPipelineWithStages(h.db, ["A"]);
  const [target, source] = await h.db
    .insert(deals)
    .values(
      ["Target", "Source"].map((title) => ({
        title,
        pipelineId: p.pipeline.id,
        stageId: p.stages[0]?.id ?? "",
        ownerId: actor.id,
        visibilityLevel: "all" as const,
      })),
    )
    .returning();
  const targetId = target?.id ?? "";
  const sourceId = source?.id ?? "";
  const sent = await shareLink(h.db, actor, { linkId, dealId: sourceId, personId: null }, signal);
  const before = await recordShareRow(linkId);

  const r = await mergeDeals(
    h.db,
    actor,
    {
      targetDealId: targetId,
      sourceDealId: sourceId,
      expectedTargetUpdatedAt: target?.updatedAt.toISOString(),
      expectedSourceUpdatedAt: source?.updatedAt.toISOString(),
    },
    signal,
  );

  expect(r.ok).toBe(true);
  expect(await recordShareRow(linkId)).toMatchObject({ token: before?.token, dealId: targetId });
  expect(
    await shareLink(h.db, actor, { linkId, dealId: targetId, personId: null }, signal),
  ).toEqual(sent);
});
