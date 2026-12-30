import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { deals } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { patchDeal } from "./dealsApi";
import { apiSend, MISSING_ID, SIG, seedBoard, seedCaller, seedDeal } from "./dealsApi.test-helpers";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function setup(db: Db) {
  const { userId, token } = await seedCaller(db);
  const board = await seedBoard(db);
  const deal = await seedDeal(db, {
    pipelineId: board.pipelineId,
    stageId: board.first,
    ownerId: userId,
  });
  const patch = (body: unknown): Promise<Response> =>
    patchDeal(db, apiSend(token, "PATCH", body), SIG(), deal.id);
  const reload = async () => (await db.select().from(deals).where(eq(deals.id, deal.id)))[0];
  return { deal, patch, reload };
}

describe("PATCH /api/v1/deals/{id} to another pipeline", () => {
  test("moves the deal when the pipeline is named together with its stage", async () => {
    await withTestDb(async (db) => {
      const { patch, deal, reload } = await setup(db);
      const other = await seedBoard(db);
      const res = await patch({
        pipelineId: other.pipelineId.toUpperCase(),
        stageId: other.second,
        title: "Moved",
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        id: deal.id,
        pipelineId: other.pipelineId,
        stageId: other.second,
        title: "Moved",
      });
      expect(await reload()).toMatchObject({ pipelineId: other.pipelineId });
    });
  });

  test("answers 404 for an archived pipeline and for one that does not exist", async () => {
    await withTestDb(async (db) => {
      const { patch, deal, reload } = await setup(db);
      const archived = await seedBoard(db, { isArchived: true });
      const answers = [];
      for (const pipelineId of [archived.pipelineId, MISSING_ID]) {
        const res = await patch({ pipelineId, stageId: archived.first, title: "Moved" });
        answers.push([res.status, await res.json()]);
      }
      expect(answers[0]).toEqual(answers[1]);
      expect(answers[0]).toMatchObject([404, { error: { id: "E_PIPELINE_001" } }]);
      expect(await reload()).toEqual(deal);
    });
  });
});
