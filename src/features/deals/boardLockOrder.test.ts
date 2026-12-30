import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dealMovedChannel } from "@/constants/boardChannels";
import { deals } from "@/db/schema";
import { mergeDeals } from "@/features/deal-workspace/mergeDeals";
import { bumpChannelVersion, type DbOrTx } from "@/server/realtime/channelVersions";
import { makeTestDb } from "@/test/db";
import { someoneWaitsForALock } from "@/test/lockWaits";
import { archiveDeal } from "./archiveDeal";
import { archiveDeals } from "./bulkArchive";
import { boardEventsDuring, readDeal, seedTwoPipelines, signal } from "./pipelineMove.test-helpers";

let h: Awaited<ReturnType<typeof makeTestDb>>;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await h.close();
});

const takeBoard = (tx: DbOrTx, pipelineId: string) =>
  bumpChannelVersion(tx, dealMovedChannel(pipelineId), signal());

async function whileBlocked<T>(steps: {
  before: (tx: DbOrTx) => Promise<unknown>;
  blocked: () => Promise<T>;
  next: (tx: DbOrTx) => Promise<unknown>;
}): Promise<T> {
  let running: Promise<PromiseSettledResult<T>[]> = Promise.resolve([]);
  await h.db.transaction(async (tx) => {
    await steps.before(tx);
    running = Promise.allSettled([steps.blocked()]);
    await someoneWaitsForALock(h.pool);
    await steps.next(tx);
  });
  const [outcome] = await running;
  if (outcome?.status !== "fulfilled") throw outcome?.reason;
  return outcome.value;
}

async function setup() {
  const s = await seedTwoPipelines(h);
  const boards = [
    { pipelineId: s.sales.id, stageId: s.salesStage(0) },
    { pipelineId: s.onboarding.id, stageId: s.onboardingStage(0) },
  ].sort((a, b) => (a.pipelineId < b.pipelineId ? -1 : 1));
  const [low, high] = boards;
  if (low === undefined || high === undefined) throw new Error("setup: boards");
  return { ...s, low, high };
}

describe.each([
  ["archive", true],
  ["unarchive", false],
])("%s", (_name, archived) => {
  const archivedAt = archived ? null : new Date("2026-12-05T09:00:00Z");

  it("tells the board the deal is on when a move got there first", async () => {
    const s = await setup();
    const deal = await s.seedDeal({ archivedAt });

    const events = await boardEventsDuring(h, [s.sales.id, s.onboarding.id], () =>
      whileBlocked({
        before: (tx) =>
          tx
            .update(deals)
            .set({ pipelineId: s.onboarding.id, stageId: s.onboardingStage(0) })
            .where(eq(deals.id, deal.id)),
        blocked: () => archiveDeal(h.db, s.actor, { dealId: deal.id, archived }, signal()),
        next: () => Promise.resolve(),
      }),
    );

    expect(events).toEqual([
      {
        pipelineId: s.onboarding.id,
        type: "deal_updated",
        data: { dealId: deal.id, pipelineId: s.onboarding.id },
      },
    ]);
  });

  it("does not hold a board while it waits for a deal that a bulk move has", async () => {
    const s = await setup();
    const first = await s.seedDeal({ archivedAt });
    const moving = await s.seedDeal({ archivedAt });

    const r = await whileBlocked({
      before: (tx) =>
        tx.update(deals).set({ updatedAt: new Date() }).where(eq(deals.id, moving.id)),
      blocked: () => archiveDeals(h.db, s.actor, [first.id, moving.id], archived, signal()),
      next: (tx) => takeBoard(tx, s.sales.id),
    });

    expect(r).toEqual({ ok: true, value: 2 });
    for (const { id } of [first, moving]) {
      expect((await readDeal(h, id)).archivedAt !== null).toBe(archived);
    }
  });

  it("takes the boards of a mixed selection in the order a move takes them", async () => {
    const s = await setup();
    const onHigh = await s.seedDeal({ ...s.high, archivedAt });
    const onLow = await s.seedDeal({ ...s.low, archivedAt });

    const r = await whileBlocked({
      before: (tx) => takeBoard(tx, s.low.pipelineId),
      blocked: () => archiveDeals(h.db, s.actor, [onHigh.id, onLow.id], archived, signal()),
      next: (tx) => takeBoard(tx, s.high.pipelineId),
    });

    expect(r).toEqual({ ok: true, value: 2 });
  });
});

describe("merge", () => {
  it.each([
    "low",
    "high",
  ] as const)("takes both boards in the order a move takes them, keeping the deal on the %s one", async (keptOn) => {
    const s = await setup();
    const target = await s.seedDeal(s[keptOn]);
    const source = await s.seedDeal(keptOn === "low" ? s.high : s.low);

    const r = await whileBlocked({
      before: (tx) => takeBoard(tx, s.low.pipelineId),
      blocked: () =>
        mergeDeals(
          h.db,
          { ...s.actor, type: "admin" },
          {
            targetDealId: target.id,
            sourceDealId: source.id,
            expectedTargetUpdatedAt: target.updatedAt.toISOString(),
            expectedSourceUpdatedAt: source.updatedAt.toISOString(),
          },
          signal(),
        ),
      next: (tx) => takeBoard(tx, s.high.pipelineId),
    });

    expect(r).toEqual({ ok: true, value: { targetId: target.id } });
  });
});
