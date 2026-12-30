import { and, eq, gt } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { changeLogs, deals } from "@/db/schema";
import { changeStage } from "@/features/deal-workspace/changeStage";
import { readDeal, seedTwoPipelines, signal } from "@/features/deals/pipelineMove.test-helpers";
import { makeTestDb } from "@/test/db";
import type { DashboardFilters, StageConversionRow } from "@/types/stats";
import { aggregateStageConversion, aggregateStageSums } from "./aggregateStages";
import { dealPerformance } from "./dealPerformance";
import { funnel } from "./funnel";
import { EVERYONE } from "./ownerIds";
import { stageConversion } from "./stageConversion";
import { stageSums } from "./stageSums";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await h.close();
});

const DEC = (day: number) => new Date(Date.UTC(2026, 11, day, 9));
const DECEMBER: DashboardFilters = {
  pipelineId: null,
  owners: EVERYONE,
  from: "2026-12-01",
  to: "2026-12-31",
  timeZone: "UTC",
};

async function setup() {
  const s = await seedTwoPipelines(h);

  async function moveOn(at: Date, dealId: string, toPipelineId: string, toStageId: string) {
    const deal = await readDeal(h, dealId);
    const beforeMove = new Date(Date.now() - 60_000);
    const r = await changeStage(
      h.db,
      s.actor,
      { dealId, toPipelineId, toStageId, expectedUpdatedAt: deal.updatedAt.toISOString() },
      signal(),
    );
    if (!r.ok) throw new Error(`move refused: ${r.error.message}`);
    await h.db
      .update(changeLogs)
      .set({ createdAt: at })
      .where(and(eq(changeLogs.entityId, dealId), gt(changeLogs.createdAt, beforeMove)));
  }

  const createdOn = (at: Date, stageAt: number) =>
    s.seedDeal({ stageId: s.salesStage(stageAt), createdAt: at, value: "100.00" });

  const conversion = (pipelineId: string) =>
    stageConversion(h.db, s.actor, { ...DECEMBER, pipelineId }, signal());
  const reached = (rows: StageConversionRow[]) => rows.map((r) => r.reached);
  const days = (rows: StageConversionRow[]) => rows.map((r) => r.medianDaysInStage);

  return { ...s, moveOn, createdOn, conversion, reached, days };
}

describe("reports after a deal moves to another pipeline", () => {
  it("credits the new pipeline only with the stage the deal entered there", async () => {
    const s = await setup();
    const deal = await s.createdOn(DEC(1), 0);
    await s.moveOn(DEC(4), deal.id, s.sales.id, s.salesStage(2));
    await s.moveOn(DEC(8), deal.id, s.onboarding.id, s.onboardingStage(0));

    expect(s.reached(await s.conversion(s.onboarding.id))).toEqual([1, 0, 0]);
  });

  it("takes the deal out of the old pipeline's funnel and leaves the other deals' rates alone", async () => {
    const s = await setup();
    const stays = await s.createdOn(DEC(1), 0);
    await s.moveOn(DEC(3), stays.id, s.sales.id, s.salesStage(1));
    const leaves = await s.createdOn(DEC(1), 0);
    await s.moveOn(DEC(8), leaves.id, s.onboarding.id, s.onboardingStage(0));

    const rows = await s.conversion(s.sales.id);
    expect(s.reached(rows)).toEqual([1, 1, 0]);
    expect(rows.map((r) => r.conversion)).toEqual([1, 1, 0]);
  });

  it("counts later movement inside the new pipeline from there on", async () => {
    const s = await setup();
    const deal = await s.createdOn(DEC(1), 2);
    await s.moveOn(DEC(8), deal.id, s.onboarding.id, s.onboardingStage(0));
    await s.moveOn(DEC(10), deal.id, s.onboarding.id, s.onboardingStage(1));

    expect(s.reached(await s.conversion(s.onboarding.id))).toEqual([1, 1, 0]);
  });

  it("starts the clock of the new stage at the move, not when the deal was created", async () => {
    const s = await setup();
    const deal = await s.createdOn(DEC(1), 0);
    await s.moveOn(DEC(11), deal.id, s.onboarding.id, s.onboardingStage(0));
    await s.moveOn(DEC(14), deal.id, s.onboarding.id, s.onboardingStage(1));
    await h.db
      .update(deals)
      .set({ status: "won", wonTime: DEC(19) })
      .where(eq(deals.id, deal.id));

    expect(s.days(await s.conversion(s.onboarding.id))).toEqual([3, 5, null]);
    expect(s.days(await s.conversion(s.sales.id))).toEqual([null, null, null]);
  });

  it("counts a deal that went there and back once, without the days it spent elsewhere", async () => {
    const s = await setup();
    const deal = await s.createdOn(DEC(1), 1);
    await s.moveOn(DEC(5), deal.id, s.onboarding.id, s.onboardingStage(2));
    await s.moveOn(DEC(15), deal.id, s.sales.id, s.salesStage(0));
    await h.db
      .update(deals)
      .set({ status: "won", wonTime: DEC(17) })
      .where(eq(deals.id, deal.id));

    const back = await s.conversion(s.sales.id);
    expect(s.reached(back)).toEqual([1, 1, 0]);
    expect(s.days(back)).toEqual([2, 4, null]);
    expect(s.reached(await s.conversion(s.onboarding.id))).toEqual([0, 0, 0]);
  });

  it("adds no days to any stage when a deal is moved after it was won", async () => {
    const s = await setup();
    const deal = await s.createdOn(DEC(1), 0);
    await h.db
      .update(deals)
      .set({ status: "won", wonTime: DEC(6) })
      .where(eq(deals.id, deal.id));
    await s.moveOn(DEC(20), deal.id, s.onboarding.id, s.onboardingStage(0));

    expect(s.days(await s.conversion(s.onboarding.id))).toEqual([null, null, null]);

    await s.moveOn(DEC(25), deal.id, s.sales.id, s.salesStage(2));
    expect(s.days(await s.conversion(s.sales.id))).toEqual([5, null, null]);
  });

  it("counts the deal once over all pipelines, as open and as nobody's win or loss", async () => {
    const s = await setup();
    const deal = await s.createdOn(DEC(1), 2);
    await s.moveOn(DEC(8), deal.id, s.onboarding.id, s.onboardingStage(1));

    const both = [s.sales.id, s.onboarding.id];
    const conversions = await Promise.all(both.map(s.conversion));
    expect(s.reached(aggregateStageConversion(conversions))).toEqual([1, 1, 0]);

    const sums = await Promise.all(
      both.map((id) => stageSums(h.db, s.actor, id, EVERYONE, signal())),
    );
    expect(aggregateStageSums(sums).map((r) => [r.dealCount, r.total])).toEqual([[1, "100.00"]]);

    const open = await Promise.all(both.map((id) => funnel(h.db, s.actor, id, EVERYONE, signal())));
    expect(open.map((rows) => rows.map((r) => r.reached))).toEqual([
      [0, 0, 0],
      [0, 1, 0],
    ]);

    const counters = await Promise.all(
      both.map((pipelineId) =>
        dealPerformance(h.db, s.actor, { ...DECEMBER, pipelineId }, signal()),
      ),
    );
    expect(counters.map((c) => [c.added.count, c.open.count, c.won.count, c.lost.count])).toEqual([
      [0, 0, 0, 0],
      [1, 1, 0, 0],
    ]);
  });

  it("takes a win and a loss along to the new pipeline, each counted once", async () => {
    const s = await setup();
    const won = await s.createdOn(DEC(1), 2);
    const lost = await s.createdOn(DEC(1), 1);
    await h.db
      .update(deals)
      .set({ status: "won", wonTime: DEC(5) })
      .where(eq(deals.id, won.id));
    await h.db
      .update(deals)
      .set({ status: "lost", lostTime: DEC(6) })
      .where(eq(deals.id, lost.id));
    const closed = async (pipelineId: string) => {
      const c = await dealPerformance(h.db, s.actor, { ...DECEMBER, pipelineId }, signal());
      return { won: c.won.count, lost: c.lost.count };
    };
    expect(await closed(s.sales.id)).toEqual({ won: 1, lost: 1 });
    expect(await closed(s.onboarding.id)).toEqual({ won: 0, lost: 0 });

    await s.moveOn(DEC(20), won.id, s.onboarding.id, s.onboardingStage(2));
    await s.moveOn(DEC(20), lost.id, s.onboarding.id, s.onboardingStage(0));

    expect(await closed(s.sales.id)).toEqual({ won: 0, lost: 0 });
    expect(await closed(s.onboarding.id)).toEqual({ won: 1, lost: 1 });
  });
});
