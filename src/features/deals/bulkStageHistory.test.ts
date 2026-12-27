import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { changeLogs, deals } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { EVERYONE } from "@/features/stats/ownerIds";
import { stageConversion } from "@/features/stats/stageConversion";
import { makeTestDb } from "@/test/db";
import { first } from "@/test/first";
import { someoneWaitsForALock } from "@/test/lockWaits";
import { bulkUpdateStage } from "./bulkActions";

let h: Awaited<ReturnType<typeof makeTestDb>>;
const signal = () => new AbortController().signal;

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await h.close();
});

function bulkEditor(id: string): PermSetUser {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set<PermissionFlagKey>(["bulk.edit", "deal.edit_any"]),
  };
}

async function seedSales() {
  const owner = await seedUser(h.db);
  const mover = await seedUser(h.db);
  const { pipeline, stages } = await seedPipelineWithStages(h.db, [
    "Qualified",
    "Proposal",
    "Negotiation",
  ]);
  const [qualified, proposal, negotiation] = stages.map((s) => s.id);
  if (qualified === undefined || proposal === undefined || negotiation === undefined) {
    throw new Error("setup: missing stages");
  }

  async function seedDeal(overrides: Partial<typeof deals.$inferInsert> = {}) {
    const rows = await h.db
      .insert(deals)
      .values({
        title: "Deal",
        pipelineId: pipeline.id,
        stageId: first(stages, "stage").id,
        ownerId: owner.id,
        visibilityLevel: "all",
        ...overrides,
      })
      .returning();
    return first(rows, "deal");
  }

  async function move(dealIds: string[], toStageId: string) {
    const r = await bulkUpdateStage(h.db, bulkEditor(mover.id), { dealIds, toStageId }, signal());
    if (!r.ok) throw new Error(`bulkUpdateStage failed: ${r.error.id}`);
    return r.value.map((row) => [row.dealId, row.outcome]);
  }

  return { pipeline, mover, qualified, proposal, negotiation, seedDeal, move };
}

async function readDeal(id: string) {
  return first(await h.db.select().from(deals).where(eq(deals.id, id)), "deal");
}

async function stageHistory(ids: string[]) {
  return h.db
    .select({
      dealId: changeLogs.entityId,
      entityType: changeLogs.entityType,
      from: changeLogs.oldValue,
      to: changeLogs.newValue,
      by: changeLogs.actorId,
    })
    .from(changeLogs)
    .where(and(inArray(changeLogs.entityId, ids), eq(changeLogs.field, "stageId")));
}

describe("bulkUpdateStage history", () => {
  it("writes one line per moved deal with its own old stage, the new stage and the person", async () => {
    const s = await seedSales();
    const old = new Date("2026-12-01T09:00:00Z");
    const a = await s.seedDeal({ stageEnteredAt: old });
    const b = await s.seedDeal({ stageId: s.proposal });

    expect(await s.move([a.id, b.id], s.negotiation)).toEqual([
      [a.id, "applied"],
      [b.id, "applied"],
    ]);

    const history = await stageHistory([a.id, b.id]);
    expect(history).toHaveLength(2);
    const line = { entityType: "deal", to: s.negotiation, by: s.mover.id };
    expect(history).toContainEqual({ ...line, dealId: a.id, from: s.qualified });
    expect(history).toContainEqual({ ...line, dealId: b.id, from: s.proposal });
    expect((await readDeal(a.id)).stageEnteredAt.getTime()).toBeGreaterThan(old.getTime());
  });

  it("writes no line for a deal that is already in the stage", async () => {
    const s = await seedSales();
    const deal = await s.seedDeal({ stageId: s.proposal });

    expect(await s.move([deal.id], s.proposal)).toEqual([[deal.id, "applied"]]);

    expect(await stageHistory([deal.id])).toEqual([]);
    expect((await readDeal(deal.id)).stageEnteredAt).toEqual(deal.stageEnteredAt);
  });

  it("writes one line for a deal that was sent twice", async () => {
    const s = await seedSales();
    const deal = await s.seedDeal();

    await s.move([deal.id, deal.id], s.proposal);

    expect(await stageHistory([deal.id])).toHaveLength(1);
  });

  it("undoes only the deal whose line cannot be written and moves the others", async () => {
    const s = await seedSales();
    const [before, broken, after] = [await s.seedDeal(), await s.seedDeal(), await s.seedDeal()];
    await h.db.execute(sql`
      CREATE FUNCTION refuse_history() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'history refused'; END $$
    `);
    await h.db.execute(
      sql.raw(`CREATE TRIGGER refuse_history BEFORE INSERT ON change_logs
        FOR EACH ROW WHEN (NEW.entity_id = '${broken.id}') EXECUTE FUNCTION refuse_history()`),
    );

    expect(await s.move([before.id, broken.id, after.id], s.proposal)).toEqual([
      [before.id, "applied"],
      [broken.id, "errored"],
      [after.id, "applied"],
    ]);

    expect(await readDeal(broken.id)).toEqual(broken);
    expect((await readDeal(before.id)).stageId).toBe(s.proposal);
    expect((await readDeal(after.id)).stageId).toBe(s.proposal);
    const history = await stageHistory([before.id, broken.id, after.id]);
    expect(history).toHaveLength(2);
    expect(new Set(history.map((line) => line.dealId))).toEqual(new Set([before.id, after.id]));
  });

  it("starts the line from the stage that a move already under way has saved", async () => {
    const s = await seedSales();
    const deal = await s.seedDeal();
    let bulk: Promise<unknown> = Promise.resolve();

    await h.db.transaction(async (tx) => {
      await tx.update(deals).set({ stageId: s.proposal }).where(eq(deals.id, deal.id));
      bulk = s.move([deal.id], s.negotiation);
      await someoneWaitsForALock(h.pool);
    });

    expect(await bulk).toEqual([[deal.id, "applied"]]);
    expect((await readDeal(deal.id)).stageId).toBe(s.negotiation);
    expect(await stageHistory([deal.id])).toEqual([
      {
        dealId: deal.id,
        entityType: "deal",
        from: s.proposal,
        to: s.negotiation,
        by: s.mover.id,
      },
    ]);
  });

  it("writes no line and keeps the stage date when a move under way got there first", async () => {
    const s = await seedSales();
    const deal = await s.seedDeal();
    const enteredAt = new Date("2026-12-11T09:00:00Z");
    let bulk: Promise<unknown> = Promise.resolve();

    await h.db.transaction(async (tx) => {
      await tx
        .update(deals)
        .set({ stageId: s.proposal, stageEnteredAt: enteredAt })
        .where(eq(deals.id, deal.id));
      bulk = s.move([deal.id], s.proposal);
      await someoneWaitsForALock(h.pool);
    });

    expect(await bulk).toEqual([[deal.id, "applied"]]);
    expect(await stageHistory([deal.id])).toEqual([]);
    expect((await readDeal(deal.id)).stageEnteredAt).toEqual(enteredAt);
  });

  it("does not move a deal that was deleted while the move waited for it", async () => {
    const s = await seedSales();
    const deal = await s.seedDeal();
    let bulk: Promise<unknown> = Promise.resolve();

    await h.db.transaction(async (tx) => {
      await tx.update(deals).set({ deletedAt: new Date() }).where(eq(deals.id, deal.id));
      bulk = s.move([deal.id], s.proposal);
      await someoneWaitsForALock(h.pool);
    });

    expect(await bulk).toEqual([[deal.id, "errored"]]);
    expect((await readDeal(deal.id)).stageId).toBe(s.qualified);
    expect(await stageHistory([deal.id])).toEqual([]);
  });

  it("splits 20 days into 10 and 10 on Insights for a deal moved half way", async () => {
    const s = await seedSales();
    const deal = await s.seedDeal({ createdAt: new Date("2026-12-01T09:00:00Z") });

    await s.move([deal.id], s.proposal);
    await h.db
      .update(changeLogs)
      .set({ createdAt: new Date("2026-12-11T09:00:00Z") })
      .where(eq(changeLogs.entityId, deal.id));
    await h.db
      .update(deals)
      .set({ status: "won", wonTime: new Date("2026-12-21T09:00:00Z") })
      .where(eq(deals.id, deal.id));

    const rows = await stageConversion(
      h.db,
      bulkEditor(s.mover.id),
      {
        pipelineId: s.pipeline.id,
        owners: EVERYONE,
        from: "2026-12-01",
        to: "2026-12-31",
        timeZone: "UTC",
      },
      signal(),
    );

    expect(rows.map((r) => [r.name, r.medianDaysInStage])).toEqual([
      ["Qualified", 10],
      ["Proposal", 10],
      ["Negotiation", null],
    ]);
  });
});
