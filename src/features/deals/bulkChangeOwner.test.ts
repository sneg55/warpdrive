import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { changeLogs, deals } from "@/db/schema";
import { type SeededPipeline, seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { makeTestDb } from "@/test/db";
import { first } from "@/test/first";
import { someoneWaitsForALock } from "@/test/lockWaits";
import { bulkChangeOwner } from "./bulkChangeOwner";

let h: Awaited<ReturnType<typeof makeTestDb>>;
let sales: SeededPipeline;
const signal = () => new AbortController().signal;

beforeAll(async () => {
  h = await makeTestDb();
  sales = await seedPipelineWithStages(h.db, ["Qualified", "Proposal"]);
}, 60_000);

afterAll(async () => {
  await h.close();
});

const OWN: PermissionFlagKey[] = ["deal.edit_own", "deal.changeOwner_own"];
const ANY: PermissionFlagKey[] = ["deal.edit_any", "deal.changeOwner_any"];

function regular(id: string, flags: PermissionFlagKey[], managed: string[] = []): PermSetUser {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    managedUserIds: new Set(managed),
    flags: new Set(flags),
  };
}

async function seedDeal(ownerId: string, overrides: Partial<typeof deals.$inferInsert> = {}) {
  const rows = await h.db
    .insert(deals)
    .values({
      title: "Deal",
      pipelineId: sales.pipeline.id,
      stageId: first(sales.stages, "stage").id,
      ownerId,
      visibilityLevel: "all",
      ...overrides,
    })
    .returning();
  return first(rows, "deal");
}

async function readDeals(ids: string[]) {
  const rows = await h.db.select().from(deals).where(inArray(deals.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

async function ownerHistory(ids: string[]) {
  return h.db
    .select({
      dealId: changeLogs.entityId,
      from: changeLogs.oldValue,
      to: changeLogs.newValue,
      by: changeLogs.actorId,
    })
    .from(changeLogs)
    .where(and(inArray(changeLogs.entityId, ids), eq(changeLogs.field, "ownerId")));
}

async function change(actor: PermSetUser, dealIds: string[], ownerId: string) {
  const r = await bulkChangeOwner(h.db, actor, { dealIds, ownerId }, signal());
  if (!r.ok) throw new Error(`bulkChangeOwner failed: ${r.error.id}`);
  return r.value.map((row) => [row.dealId, row.outcome]);
}

describe("bulkChangeOwner", () => {
  it("changes three own deals, skips a colleague's and does not find a deleted one", async () => {
    const [me, colleague, target] = [
      await seedUser(h.db),
      await seedUser(h.db),
      await seedUser(h.db),
    ];
    const mine = [await seedDeal(me.id), await seedDeal(me.id), await seedDeal(me.id)];
    const theirs = await seedDeal(colleague.id);
    const gone = await seedDeal(me.id, { deletedAt: new Date() });
    const [a, b, c] = mine.map((d) => d.id);
    const ids = [a, theirs.id, b, gone.id, c].filter((id) => id !== undefined);

    expect(await change(regular(me.id, OWN), ids, target.id)).toEqual([
      [a, "changed"],
      [theirs.id, "skipped"],
      [b, "changed"],
      [gone.id, "not_found"],
      [c, "changed"],
    ]);

    const after = await readDeals(ids);
    expect(ids.map((id) => after.get(id)?.ownerId)).toEqual([
      target.id,
      colleague.id,
      target.id,
      me.id,
      target.id,
    ]);
    const history = await ownerHistory(ids);
    expect(history).toHaveLength(3);
    expect(new Set(history.map((line) => line.dealId))).toEqual(new Set([a, b, c]));
    for (const line of history) {
      expect(line).toMatchObject({ from: me.id, to: target.id, by: me.id });
    }
  });

  it("refuses the whole request for a deactivated new owner and changes nothing", async () => {
    const me = await seedUser(h.db);
    const target = await seedUser(h.db, { isActive: false });
    const ids = [(await seedDeal(me.id)).id, (await seedDeal(me.id)).id];

    const r = await bulkChangeOwner(
      h.db,
      regular(me.id, OWN),
      { dealIds: ids, ownerId: target.id },
      signal(),
    );

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.id).toBe("E_USER_001");
    for (const row of (await readDeals(ids)).values()) expect(row.ownerId).toBe(me.id);
    expect(await ownerHistory(ids)).toEqual([]);
  });

  it("lets a manager with the team right change the team's deals only", async () => {
    const [manager, member, outsider, target] = [
      await seedUser(h.db),
      await seedUser(h.db),
      await seedUser(h.db),
      await seedUser(h.db),
    ];
    const team = await seedDeal(member.id, { visibilityLevel: "owner" });
    const other = await seedDeal(outsider.id);
    const actor = regular(manager.id, ["deal.edit_team", "deal.changeOwner_team"], [member.id]);

    expect(await change(actor, [team.id, other.id], target.id)).toEqual([
      [team.id, "changed"],
      [other.id, "skipped"],
    ]);
  });

  it("leaves a deal the new owner already has untouched, with no history line", async () => {
    const [me, target] = [await seedUser(h.db), await seedUser(h.db)];
    const deal = await seedDeal(target.id);

    expect(await change(regular(me.id, ANY), [deal.id], target.id)).toEqual([
      [deal.id, "unchanged"],
    ]);

    expect((await readDeals([deal.id])).get(deal.id)?.updatedAt).toEqual(deal.updatedAt);
    expect(await ownerHistory([deal.id])).toEqual([]);
  });

  it("does not reveal who owns a deal the actor cannot see", async () => {
    const [me, target] = [await seedUser(h.db), await seedUser(h.db)];
    const hidden = await seedDeal(target.id, { visibilityLevel: "owner" });

    expect(await change(regular(me.id, ANY), [hidden.id], target.id)).toEqual([
      [hidden.id, "not_found"],
    ]);
  });

  it("changes nothing but the owner and the update time", async () => {
    const [me, target] = [await seedUser(h.db), await seedUser(h.db)];
    const old = new Date("2026-03-01T08:00:00Z");
    const before = await seedDeal(me.id, {
      boardPosition: "12.5",
      stageEnteredAt: old,
      updatedAt: old,
      visibilityLevel: "owner",
      value: "2500.00",
    });

    await change(regular(me.id, OWN), [before.id], target.id);

    const after = (await readDeals([before.id])).get(before.id);
    expect(after).toEqual({ ...before, ownerId: target.id, updatedAt: after?.updatedAt });
    expect(after?.updatedAt.getTime()).toBeGreaterThan(old.getTime());
    expect(after?.stageEnteredAt).toEqual(old);
    expect(after?.boardPosition).toBe("12.5");
  });

  it("changes won, lost and archived deals, as the deal page does", async () => {
    const [me, target] = [await seedUser(h.db), await seedUser(h.db)];
    const won = await seedDeal(me.id, { status: "won", wonTime: new Date() });
    const lost = await seedDeal(me.id, { status: "lost", lostTime: new Date() });
    const archived = await seedDeal(me.id, { archivedAt: new Date() });

    expect(await change(regular(me.id, OWN), [won.id, lost.id, archived.id], target.id)).toEqual([
      [won.id, "changed"],
      [lost.id, "changed"],
      [archived.id, "changed"],
    ]);
  });

  it.each([
    ["deal.changeOwner", ["deal.edit_any"]],
    ["deal.edit", ["deal.changeOwner_any"]],
  ] as [string, PermissionFlagKey[]][])("skips a deal without %s", async (_missing, flags) => {
    const [me, target] = [await seedUser(h.db), await seedUser(h.db)];
    const deal = await seedDeal(me.id);

    expect(await change(regular(me.id, flags), [deal.id], target.id)).toEqual([
      [deal.id, "skipped"],
    ]);
    expect((await readDeals([deal.id])).get(deal.id)?.ownerId).toBe(me.id);
  });

  it("answers once for a deal that was sent twice", async () => {
    const [me, target] = [await seedUser(h.db), await seedUser(h.db)];
    const deal = await seedDeal(me.id);

    expect(await change(regular(me.id, OWN), [deal.id, deal.id], target.id)).toEqual([
      [deal.id, "changed"],
    ]);
    expect(await ownerHistory([deal.id])).toHaveLength(1);
  });

  it("keeps every owner when the history of one deal cannot be written", async () => {
    const [me, target] = [await seedUser(h.db), await seedUser(h.db)];
    const ids = [(await seedDeal(me.id)).id, (await seedDeal(me.id)).id];
    await h.db.execute(sql`
      CREATE FUNCTION refuse_history() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'history refused'; END $$
    `);
    await h.db.execute(
      sql.raw(`CREATE TRIGGER refuse_history BEFORE INSERT ON change_logs
        FOR EACH ROW WHEN (NEW.entity_id = '${ids[1]}') EXECUTE FUNCTION refuse_history()`),
    );

    await expect(change(regular(me.id, OWN), ids, target.id)).rejects.toThrow();

    for (const row of (await readDeals(ids)).values()) expect(row.ownerId).toBe(me.id);
    expect(await ownerHistory(ids)).toEqual([]);
  });

  it("waits for edits already under way and judges each deal by what they saved", async () => {
    const [me, colleague, target] = [
      await seedUser(h.db),
      await seedUser(h.db),
      await seedUser(h.db),
    ];
    const handedOver = await seedDeal(me.id);
    const renamed = await seedDeal(me.id);
    let bulk: Promise<unknown> = Promise.resolve();

    await h.db.transaction(async (tx) => {
      await tx.update(deals).set({ ownerId: colleague.id }).where(eq(deals.id, handedOver.id));
      await tx.update(deals).set({ title: "Renamed" }).where(eq(deals.id, renamed.id));
      bulk = change(regular(me.id, OWN), [handedOver.id, renamed.id], target.id);
      await someoneWaitsForALock(h.pool);
    });

    expect(await bulk).toEqual([
      [handedOver.id, "skipped"],
      [renamed.id, "changed"],
    ]);
    const after = await readDeals([handedOver.id, renamed.id]);
    expect(after.get(handedOver.id)?.ownerId).toBe(colleague.id);
    expect(after.get(renamed.id)).toMatchObject({ ownerId: target.id, title: "Renamed" });
  });
});
