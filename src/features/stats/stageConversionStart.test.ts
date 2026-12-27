import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { CHANGE_FIELD_STAGE_ID } from "@/constants/changeLogFields";
import { changeLogs } from "@/db/schema/changeLogs";
import { deals } from "@/db/schema/deals";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { recordChange } from "@/features/collaboration/changeLog";
import { createDeal, moveDeal } from "@/features/deals/dealActions";
import { adminSession, createSession, seedSettings } from "@/features/deals/dealMove.test-helpers";
import type { DashboardFilters } from "@/types/stats";
import { EVERYONE, onlyOwners } from "./ownerIds";
import { stageConversion } from "./stageConversion";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];
type StageName = "A" | "B" | "C";

const signal = () => new AbortController().signal;

async function setup(db: Db) {
  await seedSettings(db);
  const user = await seedUser(db);
  const { pipeline, stages } = await seedPipelineWithStages(db, ["A", "B", "C"]);
  const stageId = (name: StageName): string => {
    const stage = stages.find((s) => s.name === name);
    if (stage === undefined) throw new Error(`stage ${name}`);
    return stage.id;
  };

  const move = async (dealId: string, to: StageName, moverId = user.id) => {
    const [deal] = await db.select().from(deals).where(eq(deals.id, dealId));
    if (deal === undefined) throw new Error("deal");
    const moved = await moveDeal(
      db,
      adminSession(moverId),
      {
        dealId,
        toStageId: stageId(to),
        beforePosition: null,
        afterPosition: null,
        expectedUpdatedAt: deal.updatedAt.toISOString(),
      },
      signal(),
    );
    if (!moved.ok) throw new Error(moved.error.message);
  };

  const moveUnrecorded = async (dealId: string, to: StageName) => {
    await db
      .update(deals)
      .set({ stageId: stageId(to) })
      .where(eq(deals.id, dealId));
  };

  const createIn = async (start: StageName, path: StageName[] = [], ownerId = user.id) => {
    const created = await createDeal(
      db,
      createSession(ownerId),
      { title: `created in ${start}`, pipelineId: pipeline.id, stageId: stageId(start) },
      signal(),
    );
    if (!created.ok) throw new Error(created.error.message);
    for (const to of path) await move(created.value.id, to);
    return created.value.id;
  };

  const funnel = (filters: Partial<DashboardFilters> = {}) =>
    stageConversion(
      db,
      adminSession(user.id),
      {
        owners: EVERYONE,
        from: "2000-01-01",
        to: "2100-12-31",
        timeZone: "UTC",
        ...filters,
        pipelineId: pipeline.id,
      },
      signal(),
    );
  const reached = async (filters: Partial<DashboardFilters> = {}) =>
    (await funnel(filters)).map((r) => r.reached);

  return { user, stageId, move, moveUnrecorded, createIn, funnel, reached };
}

describe("stageConversion, stage a deal was created in", () => {
  it("still counts the late stage a deal was created in after it moves back", async () => {
    await withTestDb(async (db) => {
      const { createIn, reached } = await setup(db);
      await createIn("C", ["A"]);
      expect(await reached()).toEqual([1, 1, 1]);
    });
  });

  it("shows 4 of 10 deals reaching C when two moved there and two were created there", async () => {
    await withTestDb(async (db) => {
      const { createIn, funnel } = await setup(db);
      for (let i = 0; i < 2; i += 1) await createIn("A", ["C"]);
      for (let i = 0; i < 2; i += 1) await createIn("C", ["A"]);
      for (let i = 0; i < 6; i += 1) await createIn("A");

      const rows = await funnel();
      expect(rows.map((r) => [r.name, r.reached, Math.round(r.conversion * 100)])).toEqual([
        ["A", 10, 100],
        ["B", 4, 40],
        ["C", 4, 40],
      ]);
    });
  });

  it("credits no stage beyond the one the deal was created in", async () => {
    await withTestDb(async (db) => {
      const { createIn, reached } = await setup(db);
      await createIn("B", ["A"]);
      expect(await reached()).toEqual([1, 1, 0]);
    });
  });

  it("counts a deal once per stage however often it moves", async () => {
    await withTestDb(async (db) => {
      const { createIn, reached } = await setup(db);
      await createIn("C", ["A", "C", "B", "C", "A"]);
      expect(await reached()).toEqual([1, 1, 1]);
    });
  });

  it("counts the stage a later move left when the move into it has no history line", async () => {
    await withTestDb(async (db) => {
      const { createIn, move, moveUnrecorded, reached } = await setup(db);
      const id = await createIn("A", ["B"]);
      await moveUnrecorded(id, "C");
      await move(id, "A");
      expect(await reached()).toEqual([1, 1, 1]);
    });
  });

  it("keeps the stage a move entered when the move out of it has no history line", async () => {
    await withTestDb(async (db) => {
      const { createIn, moveUnrecorded, reached } = await setup(db);
      const id = await createIn("A", ["C"]);
      await moveUnrecorded(id, "A");
      expect(await reached()).toEqual([1, 1, 1]);
    });
  });

  it("leaves out deleted and archived deals that moved back", async () => {
    await withTestDb(async (db) => {
      const { createIn, reached } = await setup(db);
      const deleted = await createIn("C", ["A"]);
      const archived = await createIn("C", ["A"]);
      await db.update(deals).set({ deletedAt: new Date() }).where(eq(deals.id, deleted));
      await db.update(deals).set({ archivedAt: new Date() }).where(eq(deals.id, archived));
      expect(await reached()).toEqual([0, 0, 0]);
    });
  });

  it("picks deals by creation date, not by the date they moved back", async () => {
    await withTestDb(async (db) => {
      const { createIn, reached } = await setup(db);
      const id = await createIn("C", ["A"]);
      await db
        .update(deals)
        .set({ createdAt: new Date("2020-05-05T12:00:00Z") })
        .where(eq(deals.id, id));
      expect(await reached({ from: "2021-01-01" })).toEqual([0, 0, 0]);
      expect(await reached({ from: "2020-01-01", to: "2020-12-31" })).toEqual([1, 1, 1]);
    });
  });

  it("follows the owner of the deal, not the person who moved it back", async () => {
    await withTestDb(async (db) => {
      const { createIn, move, reached, user } = await setup(db);
      const other = await seedUser(db);
      const mine = await createIn("C");
      await move(mine, "A", other.id);
      await createIn("C", ["A"], other.id);
      expect(await reached({ owners: onlyOwners([user.id]) })).toEqual([1, 1, 1]);
      expect(await reached()).toEqual([2, 2, 2]);
    });
  });

  it("ignores a starting stage that belongs to another pipeline", async () => {
    await withTestDb(async (db) => {
      const { createIn, reached, stageId, user } = await setup(db);
      const elsewhere = await seedPipelineWithStages(db, ["X", "Y", "Z"]);
      const id = await createIn("A");
      await recordChange(
        db,
        {
          entityType: "deal",
          entityId: id,
          field: CHANGE_FIELD_STAGE_ID,
          oldValue: elsewhere.stages[2]?.id,
          newValue: stageId("A"),
          actorId: user.id,
        },
        signal(),
      );
      expect(await reached()).toEqual([1, 0, 0]);
    });
  });

  it("keeps the days in each stage as they were", async () => {
    await withTestDb(async (db) => {
      const { createIn, funnel } = await setup(db);
      const id = await createIn("C", ["A"]);
      await db
        .update(deals)
        .set({
          createdAt: new Date("2026-12-01T12:00:00Z"),
          status: "won",
          wonTime: new Date("2026-12-21T12:00:00Z"),
        })
        .where(eq(deals.id, id));
      await db
        .update(changeLogs)
        .set({ createdAt: new Date("2026-12-08T12:00:00Z") })
        .where(eq(changeLogs.entityId, id));
      expect((await funnel()).map((r) => r.medianDaysInStage)).toEqual([13, null, 7]);
    });
  });
});
