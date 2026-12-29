import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { dealMovedChannel } from "@/constants/boardChannels";
import { ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { channelVersions, dealLabels, deals, labels, organizations, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { LABELS_PER_ENTITY_MAX } from "@/features/labels/labelsSchema";
import type { PermSetUser } from "@/features/permissions/effective";
import { mergeDeals } from "./mergeDeals";

type DealValues = Partial<typeof deals.$inferInsert>;

const signal = new AbortController().signal;

function actorWith(id: string, type: "admin" | "regular" = "admin"): PermSetUser {
  return { id, type, isActive: true, groupIds: new Set(), flags: new Set(["deal.edit_own"]) };
}

async function mergePair(db: Db, actor: PermSetUser, kept: DealValues, merged: DealValues) {
  const { pipeline, stages } = await seedPipelineWithStages(db, ["A", "B"]);
  const [first, second] = stages;
  if (first === undefined || second === undefined) throw new Error("stages missing");
  const shared = { pipelineId: pipeline.id, ownerId: actor.id, visibilityLevel: "all" as const };
  const [target, source] = await db
    .insert(deals)
    .values([
      { ...shared, title: "Acme renewal", stageId: first.id, ...kept },
      { ...shared, title: "Acme renewal 2027", stageId: second.id, ...merged },
    ])
    .returning();
  if (target === undefined || source === undefined) throw new Error("deal seed failed");
  const result = await mergeDeals(
    db,
    actor,
    {
      targetDealId: target.id,
      sourceDealId: source.id,
      expectedTargetUpdatedAt: target.updatedAt.toISOString(),
      expectedSourceUpdatedAt: source.updatedAt.toISOString(),
    },
    signal,
  );
  const [keptAfter] = await db.select().from(deals).where(eq(deals.id, target.id));
  const [mergedAfter] = await db.select().from(deals).where(eq(deals.id, source.id));
  if (keptAfter === undefined || mergedAfter === undefined) throw new Error("deals missing");
  return { result, target, keptAfter, mergedAfter };
}

const FULL_DEAL = {
  value: "50000.00",
  expectedCloseDate: "2027-01-31",
  sourceChannel: "Referral",
  sourceChannelId: "partner-7",
  customFields: { tier: "Gold", regions: ["emea"] },
};

it("fills an empty deal with what only the merged one had", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const shared = { ownerId: user.id, visibilityLevel: "all" as const };
    const [org] = await db
      .insert(organizations)
      .values({ ...shared, name: "Acme" })
      .returning();
    const [person] = await db
      .insert(persons)
      .values({ ...shared, name: "Jane Roe" })
      .returning();
    const merged = { ...FULL_DEAL, orgId: org?.id, personId: person?.id };

    const { result, keptAfter } = await mergePair(db, actorWith(user.id), {}, merged);

    expect(result.ok).toBe(true);
    expect(keptAfter).toMatchObject({ ...merged, title: "Acme renewal" });
  });
});

it("never replaces a detail the kept deal has, a value of zero included", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const other = await seedUser(db);
    const shared = { ownerId: user.id, visibilityLevel: "all" as const };
    const [keptOrg, mergedOrg] = await db
      .insert(organizations)
      .values([
        { ...shared, name: "Acme" },
        { ...shared, name: "Globex" },
      ])
      .returning();
    const [keptPerson, mergedPerson] = await db
      .insert(persons)
      .values([
        { ...shared, name: "Jane Roe" },
        { ...shared, name: "John Doe" },
      ])
      .returning();
    const kept = {
      value: "0.00",
      expectedCloseDate: "2026-12-31",
      sourceChannel: "Website",
      orgId: keptOrg?.id,
      personId: keptPerson?.id,
    };

    const { target, keptAfter } = await mergePair(
      db,
      actorWith(user.id),
      { ...kept, customFields: { tier: "Silver", seats: 0 } },
      {
        ...FULL_DEAL,
        orgId: mergedOrg?.id,
        personId: mergedPerson?.id,
        customFields: { tier: "Gold", seats: 50, region: "EMEA" },
        status: "won",
        wonTime: new Date("2026-12-01T00:00:00.000Z"),
        ownerId: other.id,
        visibilityLevel: "owner",
        visibleToUserIds: [other.id],
      },
    );

    expect(keptAfter).toMatchObject({
      ...kept,
      sourceChannelId: null,
      title: target.title,
      stageId: target.stageId,
      status: "open",
      wonTime: null,
      ownerId: user.id,
      visibilityLevel: "all",
      visibleToUserIds: [],
    });
    expect(keptAfter.customFields).toEqual({ tier: "Silver", seats: 0, region: "EMEA" });
  });
});

it("does not blank a detail because the merged deal has none", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const cleared = { customFields: { tier: "", regions: [] } };
    const { keptAfter } = await mergePair(db, actorWith(user.id), FULL_DEAL, cleared);
    expect(keptAfter).toMatchObject(FULL_DEAL);
  });
});

it("leaves out a person and an organization the actor cannot see", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const other = await seedUser(db);
    const hidden = { ownerId: other.id, visibilityLevel: "owner" as const };
    const [org] = await db
      .insert(organizations)
      .values({ ...hidden, name: "Acme" })
      .returning();
    const [person] = await db
      .insert(persons)
      .values({ ...hidden, name: "Jane Roe" })
      .returning();
    const merged = { value: "50000.00", orgId: org?.id, personId: person?.id };

    const { keptAfter } = await mergePair(db, actorWith(user.id, "regular"), {}, merged);

    expect(keptAfter).toMatchObject({ value: "50000.00", orgId: null, personId: null });
  });
});

it("combines the labels of both deals, also in the label catalog", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const { keptAfter } = await mergePair(
      db,
      actorWith(user.id),
      { labels: ["Hot"] },
      { labels: ["hot", "Renewal"] },
    );
    const linked = await db
      .select({ name: labels.name })
      .from(dealLabels)
      .innerJoin(labels, eq(labels.id, dealLabels.labelId))
      .where(eq(dealLabels.dealId, keptAfter.id));
    expect(keptAfter.labels).toEqual(["Hot", "Renewal"]);
    expect(linked.map((label) => label.name).sort()).toEqual(["Hot", "Renewal"]);
  });
});

it("refuses to merge deals with too many labels between them, and changes nothing", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const many = Array.from({ length: LABELS_PER_ENTITY_MAX }, (_, index) => `Kept ${index}`);
    const { result, target, keptAfter, mergedAfter } = await mergePair(
      db,
      actorWith(user.id),
      { labels: many },
      { ...FULL_DEAL, labels: ["Extra"] },
    );
    expect(result).toMatchObject({ ok: false, error: { id: ERROR_IDS.DEAL_MERGE_LABEL_LIMIT } });
    expect(keptAfter).toEqual(target);
    expect(mergedAfter.deletedAt).toBeNull();
  });
});

it("takes over a missing source ID when both deals came from the same channel", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const { keptAfter } = await mergePair(
      db,
      actorWith(user.id),
      { sourceChannel: "Referral" },
      { sourceChannel: "Referral", sourceChannelId: "partner-7" },
    );
    expect(keptAfter).toMatchObject({ sourceChannel: "Referral", sourceChannelId: "partner-7" });
  });
});

it("refreshes open boards of the kept deal's pipeline, when the deals sit in different ones", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const { pipeline, stages } = await seedPipelineWithStages(db, ["Elsewhere"]);
    const elsewhere = { pipelineId: pipeline.id, stageId: stages[0]?.id };
    const { target } = await mergePair(db, actorWith(user.id), {}, { ...FULL_DEAL, ...elsewhere });
    const bumped = await db
      .select()
      .from(channelVersions)
      .where(eq(channelVersions.channel, dealMovedChannel(target.pipelineId)));
    expect(bumped).toHaveLength(1);
  });
});
