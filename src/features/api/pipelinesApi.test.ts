import { isNull } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { lostReasons, visibilityGroups } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { updateSettings } from "@/features/settings/settingsRepo";
import { apiGet, errorId, MISSING_ID, SIG, seedBoard, seedCaller } from "./dealsApi.test-helpers";
import { getLostReasons, getPipelineStages, getPipelines } from "./pipelinesApi";

async function seedHiddenBoard(db: Parameters<typeof seedBoard>[0]): ReturnType<typeof seedBoard> {
  const [group] = await db.insert(visibilityGroups).values({ name: "Private" }).returning();
  return seedBoard(db, { visibilityGroupId: group?.id });
}

describe("pipelines API", () => {
  test("a write-only token cannot read pipelines, stages or lost reasons", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db, { scopes: ["write"] });
      const responses = [
        await getPipelines(db, apiGet(token), SIG()),
        await getPipelineStages(db, apiGet(token), SIG(), MISSING_ID),
        await getLostReasons(db, apiGet(token), SIG()),
      ];
      for (const res of responses) {
        expect(res.status).toBe(403);
        expect(await errorId(res)).toBe("E_API_003");
      }
    });
  });

  test("lists only the visible pipelines, with id and name", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db, { isAdmin: false });
      const board = await seedBoard(db, { name: "Sales" });
      await seedHiddenBoard(db);
      await seedBoard(db, { name: "Old", isArchived: true });
      const res = await getPipelines(db, apiGet(token), SIG());
      expect(res.status).toBe(200);
      const body = (await res.json()) as { id: string; name: string }[];
      expect(body.filter((p) => p.id === board.pipelineId)).toEqual([
        { id: board.pipelineId, name: "Sales" },
      ]);
      expect(body.map((p) => p.name)).not.toContain("Old");
      expect(body.some((p) => p.name.startsWith("Pipeline-"))).toBe(false);
    });
  });

  test("lists stages in board order, also for an uppercase id", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db);
      const board = await seedBoard(db);
      const res = await getPipelineStages(db, apiGet(token), SIG(), board.pipelineId.toUpperCase());
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([
        { id: board.first, name: "Lead in", position: 0 },
        { id: board.second, name: "Offer sent", position: 1 },
      ]);
    });
  });

  test("an unknown, malformed or invisible pipeline answers 404 E_PIPELINE_001", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db, { isAdmin: false });
      const hidden = await seedHiddenBoard(db);
      for (const id of [MISSING_ID, "nope", hidden.pipelineId]) {
        const res = await getPipelineStages(db, apiGet(token), SIG(), id);
        expect(res.status).toBe(404);
        expect(await errorId(res)).toBe("E_PIPELINE_001");
      }
    });
  });

  test("lists active lost reasons and whether one is required", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db);
      await db.insert(lostReasons).values({ name: "Gone", archivedAt: new Date() });
      const active = await db
        .select({ id: lostReasons.id, name: lostReasons.name })
        .from(lostReasons)
        .where(isNull(lostReasons.archivedAt));
      const before = (await (await getLostReasons(db, apiGet(token), SIG())).json()) as {
        requiresLostReason: boolean;
        lostReasons: unknown[];
      };
      expect(before.requiresLostReason).toBe(false);
      expect(before.lostReasons).toHaveLength(active.length);
      expect(before.lostReasons).toEqual(expect.arrayContaining(active));

      await updateSettings(db, { requireLostReason: true }, SIG());
      const after = await getLostReasons(db, apiGet(token), SIG());
      expect(await after.json()).toMatchObject({ requiresLostReason: true });
    });
  });
});
