import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deals, pipelines } from "@/db/schema";
import { makeTestDb } from "@/test/db";
import {
  allRoutes,
  boardEventsDuring,
  editor,
  hidePipeline,
  type MoveRoute,
  readDeal,
  readMoveLines,
  seedTwoPipelines,
  singleDealRoutes,
} from "./pipelineMove.test-helpers";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await h.close();
});

async function refusal(
  route: MoveRoute,
  ...args: [Parameters<MoveRoute>[1], Parameters<MoveRoute>[2]]
) {
  const r = await route(h, ...args);
  return r.ok ? null : { id: r.error.id, message: r.error.message };
}

describe.each(allRoutes)("%s to a stage of another pipeline", (_name, route) => {
  it("moves the same deal into the named pipeline and stage", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal({ stageEnteredAt: new Date("2026-12-01T09:00:00Z") });

    const r = await route(h, s.actor, {
      deal,
      toPipelineId: s.onboarding.id,
      toStageId: s.onboardingStage(1),
    });

    expect(r.ok).toBe(true);
    const after = await readDeal(h, deal.id);
    expect(after).toMatchObject({
      pipelineId: s.onboarding.id,
      stageId: s.onboardingStage(1),
      status: "open",
      createdAt: deal.createdAt,
    });
    expect(after.stageEnteredAt.getTime()).toBeGreaterThan(deal.stageEnteredAt.getTime());
  });

  it("puts the deal below the deals already in the target stage", async () => {
    const s = await seedTwoPipelines(h);
    const target = { pipelineId: s.onboarding.id, stageId: s.onboardingStage(0) };
    await s.seedDeal({ ...target, boardPosition: "40" });
    const deal = await s.seedDeal({ boardPosition: "3" });

    await route(h, s.actor, { deal, toPipelineId: target.pipelineId, toStageId: target.stageId });

    expect(Number((await readDeal(h, deal.id)).boardPosition)).toBeGreaterThan(40);
  });

  it("records one pipeline line and one stage line", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal();

    await route(h, s.actor, {
      deal,
      toPipelineId: s.onboarding.id,
      toStageId: s.onboardingStage(0),
    });

    expect(await readMoveLines(h, deal.id)).toEqual([
      { field: "pipelineId", from: s.sales.id, to: s.onboarding.id },
      { field: "stageId", from: s.salesStage(1), to: s.onboardingStage(0) },
    ]);
  });

  it("tells both boards, without naming the target pipeline on the board the deal left", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal();

    const events = await boardEventsDuring(h, [s.sales.id, s.onboarding.id], () =>
      route(h, s.actor, {
        deal,
        toPipelineId: s.onboarding.id,
        toStageId: s.onboardingStage(0),
      }),
    );

    expect(events).toHaveLength(2);
    for (const pipelineId of [s.sales.id, s.onboarding.id]) {
      expect(events).toContainEqual({
        pipelineId,
        type: "deal_updated",
        data: { dealId: deal.id, pipelineId },
      });
    }
  });

  it("refuses a hidden, an archived and a missing pipeline in the same words", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal();
    const hidden = await seedTwoPipelines(h);
    await hidePipeline(h, hidden.onboarding.id);
    const archived = await seedTwoPipelines(h);
    await h.db
      .update(pipelines)
      .set({ isArchived: true })
      .where(eq(pipelines.id, archived.onboarding.id));

    const refusals = [
      await refusal(route, s.actor, {
        deal,
        toPipelineId: hidden.onboarding.id,
        toStageId: hidden.onboardingStage(0),
      }),
      await refusal(route, s.actor, {
        deal,
        toPipelineId: archived.onboarding.id,
        toStageId: archived.onboardingStage(0),
      }),
      await refusal(route, s.actor, {
        deal,
        toPipelineId: randomUUID(),
        toStageId: randomUUID(),
      }),
    ];

    const expected = {
      id: ERROR_IDS.PIPELINE_NOT_FOUND,
      message: "Pipeline not found, archived, or not visible to you",
    };
    expect(refusals).toEqual([expected, expected, expected]);
    expect(await readDeal(h, deal.id)).toEqual(deal);
    expect(await readMoveLines(h, deal.id)).toEqual([]);
  });

  it("lets a member of the target pipeline's group move a deal there", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal();
    const groupId = await hidePipeline(h, s.onboarding.id);

    const r = await route(h, editor(s.mover.id, [groupId]), {
      deal,
      toPipelineId: s.onboarding.id,
      toStageId: s.onboardingStage(0),
    });

    expect(r.ok).toBe(true);
    expect((await readDeal(h, deal.id)).pipelineId).toBe(s.onboarding.id);
  });

  it("refuses a stage that is not in the named pipeline", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal();

    const refused = await refusal(route, s.actor, {
      deal,
      toPipelineId: s.onboarding.id,
      toStageId: s.salesStage(2),
    });

    expect(refused?.id).toBe(ERROR_IDS.DEAL_STAGE_MISMATCH);
    expect(await readDeal(h, deal.id)).toEqual(deal);
  });

  it("treats naming the deal's own pipeline as an ordinary stage change", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal();

    await route(h, s.actor, { deal, toPipelineId: s.sales.id, toStageId: s.salesStage(2) });

    expect(await readMoveLines(h, deal.id)).toEqual([
      { field: "stageId", from: s.salesStage(1), to: s.salesStage(2) },
    ]);
  });
});

describe.each(singleDealRoutes)("%s and closed or archived deals", (_name, route) => {
  it.each([
    ["won", { status: "won" as const, wonTime: new Date("2026-12-05T09:00:00Z") }],
    ["lost", { status: "lost" as const, lostTime: new Date("2026-12-05T09:00:00Z") }],
    ["archived", { archivedAt: new Date("2026-12-05T09:00:00Z") }],
  ])("moves a %s deal and leaves it %s", async (_state, state) => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal(state);

    const r = await route(h, s.actor, {
      deal,
      toPipelineId: s.onboarding.id,
      toStageId: s.onboardingStage(0),
    });

    expect(r.ok).toBe(true);
    expect(await readDeal(h, deal.id)).toMatchObject({ ...state, pipelineId: s.onboarding.id });
  });

  it("refuses a move by someone who may see but not edit the deal", async () => {
    const s = await seedTwoPipelines(h);
    const deal = await s.seedDeal();
    const reader = { ...s.actor, id: randomUUID(), flags: new Set<never>() };

    const refused = await refusal(route, reader, {
      deal,
      toPipelineId: s.onboarding.id,
      toStageId: s.onboardingStage(0),
    });

    expect(refused?.id).toBe(ERROR_IDS.PERM_DENIED);
    expect(await readDeal(h, deal.id)).toEqual(deal);
  });
});

describe("moves crossing each other", () => {
  it("lets two deals swap pipelines at the same time", async () => {
    const s = await seedTwoPipelines(h);
    const [, route] = allRoutes[0] ?? [];
    if (route === undefined) throw new Error("setup: no route");
    const rounds = Array.from({ length: 12 }, async () => {
      const there = await s.seedDeal();
      const back = await s.seedDeal({
        pipelineId: s.onboarding.id,
        stageId: s.onboardingStage(0),
      });
      return Promise.all([
        route(h, s.actor, {
          deal: there,
          toPipelineId: s.onboarding.id,
          toStageId: s.onboardingStage(0),
        }),
        route(h, s.actor, { deal: back, toPipelineId: s.sales.id, toStageId: s.salesStage(0) }),
      ]);
    });

    const results = (await Promise.all(rounds)).flat();

    expect(results.every((r) => r.ok)).toBe(true);
    expect(
      await h.db.select().from(deals).where(eq(deals.pipelineId, s.onboarding.id)),
    ).toHaveLength(12);
  });
});
