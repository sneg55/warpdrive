import { readFileSync } from "node:fs";
import { join } from "node:path";
import { eq, type SQL, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  activities,
  activityParticipants,
  files,
  importBatches,
  importExternalIds,
} from "@/db/schema";
import { activityTypes } from "@/db/schema/activityTypes";
import { deals } from "@/db/schema/deals";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { insertLead } from "./leadConvert.test-helpers";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];
type Overrides = Partial<typeof activities.$inferInsert> & { updatedAt?: Date | SQL };

const MIGRATION = join(process.cwd(), "drizzle", "0104_merge_converted_lead_tasks.sql");
const CREATED = sql`'2026-11-01T00:00:00.123456Z'::timestamptz`;
const COPIED = sql`'2026-11-01T00:00:00.123Z'::timestamptz`;
const CONVERTED = new Date("2026-11-10T00:00:00Z");
const AFTER_CONVERSION = new Date("2026-11-20T00:00:00Z");

async function runMigration(db: TestDb): Promise<void> {
  for (const statement of readFileSync(MIGRATION, "utf8").split("--> statement-breakpoint")) {
    await db.execute(sql.raw(statement));
  }
}

async function seedPair(db: TestDb, original: Overrides, copy: Overrides) {
  const owner = await seedUser(db);
  const pipe = await seedPipelineWithStages(db, ["Qualify"]);
  const [type] = await db.select({ id: activityTypes.id }).from(activityTypes).limit(1);
  const [deal] = await db
    .insert(deals)
    .values({
      title: "Converted",
      pipelineId: pipe.pipeline.id,
      stageId: pipe.stages[0]?.id ?? "",
      ownerId: owner.id,
      visibilityLevel: "all",
      createdAt: CONVERTED,
    })
    .returning();
  const dealId = deal?.id ?? "";
  const lead = await insertLead(db, owner.id, { convertedDealId: dealId });
  const base = {
    typeId: type?.id ?? "",
    subject: "Call",
    ownerId: owner.id,
    assigneeId: owner.id,
  };
  const [onLead] = await db
    .insert(activities)
    .values({ ...base, leadId: lead.id, createdAt: CREATED, updatedAt: CREATED, ...original })
    .returning();
  const [onDeal] = await db
    .insert(activities)
    .values({ ...base, dealId, createdAt: COPIED, updatedAt: CONVERTED, ...copy })
    .returning();
  return {
    ownerId: owner.id,
    dealId,
    leadId: lead.id,
    onLead: onLead?.id ?? "",
    onDeal: onDeal?.id ?? "",
  };
}

async function stateOf(db: TestDb, id: string) {
  const [row] = await db.select().from(activities).where(eq(activities.id, id));
  return { dealId: row?.dealId, leadId: row?.leadId, live: row?.deletedAt === null };
}

async function placements(db: TestDb) {
  const rows = await db.select().from(activities).orderBy(activities.id);
  return rows.map((a) => [a.id, a.leadId, a.dealId, a.deletedAt]);
}

describe("migration 0104 merges tasks that lead conversion duplicated", () => {
  it("keeps the original on the deal, so its queued reminder still fires, and drops the copy", async () => {
    await withTestDb(async (db) => {
      const pair = await seedPair(db, {}, {});
      await runMigration(db);
      expect(await stateOf(db, pair.onLead)).toEqual({
        dealId: pair.dealId,
        leadId: null,
        live: true,
      });
      expect((await stateOf(db, pair.onDeal)).live).toBe(false);
    });
  });

  it("drops the original when the copy on the deal was completed", async () => {
    await withTestDb(async (db) => {
      const pair = await seedPair(
        db,
        {},
        { done: true, doneAt: AFTER_CONVERSION, updatedAt: AFTER_CONVERSION },
      );
      await runMigration(db);
      expect((await stateOf(db, pair.onLead)).live).toBe(false);
      expect((await stateOf(db, pair.onDeal)).live).toBe(true);
    });
  });

  it.each<[string, Overrides, Overrides]>([
    ["the original was edited after conversion", { updatedAt: AFTER_CONVERSION }, {}],
    ["the original is done", { done: true, doneAt: CONVERTED }, {}],
    ["the open copy was edited", {}, { updatedAt: AFTER_CONVERSION }],
    ["the copy was already deleted", {}, { deletedAt: AFTER_CONVERSION }],
    ["the deal's task is unrelated", {}, { createdAt: CONVERTED }],
  ])("changes nothing when %s", async (_name, original, copy) => {
    await withTestDb(async (db) => {
      const pair = await seedPair(db, original, copy);
      const before = [await stateOf(db, pair.onLead), await stateOf(db, pair.onDeal)];
      await runMigration(db);
      expect([await stateOf(db, pair.onLead), await stateOf(db, pair.onDeal)]).toEqual(before);
    });
  });

  it("changes nothing when two tasks created together both match", async () => {
    await withTestDb(async (db) => {
      const pair = await seedPair(db, {}, { done: true, doneAt: AFTER_CONVERSION });
      const [copy] = await db.select().from(activities).where(eq(activities.id, pair.onDeal));
      if (copy === undefined) return expect.unreachable();
      const twin = { typeId: copy.typeId, subject: copy.subject, ownerId: copy.ownerId };
      await db.insert(activities).values([
        {
          ...twin,
          assigneeId: copy.ownerId,
          leadId: pair.leadId,
          createdAt: CREATED,
          updatedAt: CREATED,
        },
        {
          ...twin,
          assigneeId: copy.ownerId,
          dealId: pair.dealId,
          createdAt: COPIED,
          updatedAt: CONVERTED,
        },
      ]);
      const before = await placements(db);
      await runMigration(db);
      expect(await placements(db)).toEqual(before);
    });
  });

  it.each<["onLead" | "onDeal", Overrides]>([
    ["onDeal", {}],
    ["onLead", { done: true, doneAt: AFTER_CONVERSION }],
  ])("changes nothing when the task to drop (%s) has a file", async (dropped, copy) => {
    await withTestDb(async (db) => {
      const pair = await seedPair(db, {}, copy);
      await db.insert(files).values({
        entityType: "activity",
        entityId: pair[dropped],
        filename: "brief.pdf",
        s3Key: "k",
        sizeBytes: 1,
        contentType: "application/pdf",
        uploadedBy: pair.ownerId,
      });
      const before = await placements(db);
      await runMigration(db);
      expect(await placements(db)).toEqual(before);
    });
  });

  it("changes nothing when the task to drop is the one an import would update", async () => {
    await withTestDb(async (db) => {
      const pair = await seedPair(db, {}, { done: true, doneAt: AFTER_CONVERSION });
      const [batch] = await db
        .insert(importBatches)
        .values({
          targetEntity: "activity",
          filename: "activities.csv",
          createdBy: pair.ownerId,
        })
        .returning();
      await db.insert(importExternalIds).values({
        source: "pipedrive",
        entity: "activity",
        externalId: "1",
        localId: pair.onLead,
        batchId: batch?.id ?? "",
      });
      const before = await placements(db);
      await runMigration(db);
      expect(await placements(db)).toEqual(before);
    });
  });

  it("changes nothing when the converted deal was deleted", async () => {
    await withTestDb(async (db) => {
      const pair = await seedPair(db, {}, {});
      await db.update(deals).set({ deletedAt: AFTER_CONVERSION }).where(eq(deals.id, pair.dealId));
      const before = await placements(db);
      await runMigration(db);
      expect(await placements(db)).toEqual(before);
    });
  });

  it("changes nothing when the two tasks have different participants", async () => {
    await withTestDb(async (db) => {
      const pair = await seedPair(db, {}, {});
      const guest = await seedUser(db);
      await db.insert(activityParticipants).values({ activityId: pair.onLead, userId: guest.id });
      await runMigration(db);
      expect((await stateOf(db, pair.onLead)).leadId).toBe(pair.leadId);
      expect((await stateOf(db, pair.onDeal)).live).toBe(true);
    });
  });
});
