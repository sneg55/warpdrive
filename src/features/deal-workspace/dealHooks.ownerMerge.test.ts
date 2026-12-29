import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { changeLogs, deals } from "@/db/schema";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { bulkChangeOwner } from "@/features/deals/bulkChangeOwner";
import { adminSession } from "@/features/deals/dealMove.test-helpers";
import { makeTestDb } from "@/test/db";
import type { DealHooks } from "@/types/extensionDealHooks";
import { err, ok } from "@/types/result";
import { changeOwner } from "./changeOwner";
import { mergeDeals } from "./mergeDeals";

const hooks = vi.hoisted((): DealHooks => ({}));
vi.mock("@/extensions/server/dealHooks", () => ({ dealHooks: hooks }));

let h: Awaited<ReturnType<typeof makeTestDb>>;
const sig = (): AbortSignal => new AbortController().signal;
const refuse = () =>
  Promise.resolve(err(new AppError(ERROR_IDS.DEAL_INPUT_INVALID, "refused by hook")));

beforeAll(async () => {
  h = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await h.close();
});

beforeEach(() => {
  delete hooks.ownerChanged;
  delete hooks.beforeMerge;
  delete hooks.merged;
});

async function seedTwoDeals() {
  const owner = await seedUser(h.db);
  const next = await seedUser(h.db);
  const p = await seedPipelineWithStages(h.db, ["A"]);
  const values = {
    pipelineId: p.pipeline.id,
    stageId: p.stages[0]!.id,
    ownerId: owner.id,
    visibilityLevel: "all" as const,
  };
  const rows = await h.db
    .insert(deals)
    .values([
      { ...values, title: "First" },
      { ...values, title: "Second" },
    ])
    .returning();
  return { owner, next, first: rows[0]!, second: rows[1]! };
}

async function reload(id: string) {
  const [row] = await h.db.select().from(deals).where(eq(deals.id, id));
  return row;
}

describe("ownerChanged hook", () => {
  function change(seed: Awaited<ReturnType<typeof seedTwoDeals>>, ownerId: string) {
    return changeOwner(
      h.db,
      adminSession(seed.owner.id),
      { dealId: seed.first.id, ownerId, expectedUpdatedAt: seed.first.updatedAt.toISOString() },
      sig(),
    );
  }

  it("runs inside the transaction with the previous owner", async () => {
    const seed = await seedTwoDeals();
    const ownerChanged = vi.fn<NonNullable<DealHooks["ownerChanged"]>>(async (tx, event) => {
      await tx.update(deals).set({ title: "Set by hook" }).where(eq(deals.id, event.deal.id));
      return ok(undefined);
    });
    hooks.ownerChanged = ownerChanged;
    expect((await change(seed, seed.next.id)).ok).toBe(true);
    expect(ownerChanged.mock.calls.map((call) => call[1])).toMatchObject([
      {
        deal: { id: seed.first.id, ownerId: seed.next.id },
        previousOwnerId: seed.owner.id,
        actorId: seed.owner.id,
      },
    ]);
    expect((await reload(seed.first.id))?.title).toBe("Set by hook");
  });

  it("returns the row the hook left", async () => {
    const seed = await seedTwoDeals();
    hooks.ownerChanged = async (tx, event) => {
      await tx
        .update(deals)
        .set({ title: "Set by hook", updatedAt: new Date("2030-01-01T00:00:00.000Z") })
        .where(eq(deals.id, event.deal.id));
      return ok(undefined);
    };
    const r = await change(seed, seed.next.id);
    const stored = await reload(seed.first.id);
    expect(stored?.title).toBe("Set by hook");
    expect(r.ok && r.value).toEqual(stored);
  });

  it("a refusal rolls back the new owner and its history", async () => {
    const seed = await seedTwoDeals();
    hooks.ownerChanged = refuse;
    const r = await change(seed, seed.next.id);
    expect(!r.ok && r.error.id).toBe(ERROR_IDS.DEAL_INPUT_INVALID);
    expect(await reload(seed.first.id)).toEqual(seed.first);
    const log = await h.db.select().from(changeLogs).where(eq(changeLogs.entityId, seed.first.id));
    expect(log).toEqual([]);
  });

  it("does not run when the owner stays the same", async () => {
    const seed = await seedTwoDeals();
    hooks.ownerChanged = vi.fn(refuse);
    expect((await change(seed, seed.owner.id)).ok).toBe(true);
    expect(hooks.ownerChanged).not.toHaveBeenCalled();
  });

  it("a refusal for one deal of a bulk change skips that deal only", async () => {
    const seed = await seedTwoDeals();
    hooks.ownerChanged = (_tx, event) =>
      event.deal.id === seed.first.id ? refuse() : Promise.resolve(ok(undefined));
    const r = await bulkChangeOwner(
      h.db,
      adminSession(seed.owner.id),
      { dealIds: [seed.first.id, seed.second.id], ownerId: seed.next.id },
      sig(),
    );
    expect(r.ok && r.value.map((row) => row.outcome)).toEqual(["skipped", "changed"]);
    expect((await reload(seed.first.id))?.ownerId).toBe(seed.owner.id);
    expect((await reload(seed.second.id))?.ownerId).toBe(seed.next.id);
  });
});

describe("merge hooks", () => {
  function merge(seed: Awaited<ReturnType<typeof seedTwoDeals>>) {
    return mergeDeals(
      h.db,
      adminSession(seed.owner.id),
      {
        targetDealId: seed.first.id,
        sourceDealId: seed.second.id,
        expectedTargetUpdatedAt: seed.first.updatedAt.toISOString(),
        expectedSourceUpdatedAt: seed.second.updatedAt.toISOString(),
      },
      sig(),
    );
  }

  it("checks before the source is removed and repoints after, in one transaction", async () => {
    const seed = await seedTwoDeals();
    const sourceDeleted: boolean[] = [];
    const observe: NonNullable<DealHooks["merged"]> = async (tx, event) => {
      expect(event).toEqual({
        targetDealId: seed.first.id,
        sourceDealId: seed.second.id,
        actorId: seed.owner.id,
      });
      const [source] = await tx.select().from(deals).where(eq(deals.id, event.sourceDealId));
      sourceDeleted.push(source?.deletedAt !== null);
      return ok(undefined);
    };
    hooks.beforeMerge = observe;
    hooks.merged = observe;
    expect((await merge(seed)).ok).toBe(true);
    expect(sourceDeleted).toEqual([false, true]);
  });

  it.each([
    "beforeMerge",
    "merged",
  ] as const)("a refusal in %s leaves both deals as they were", async (name) => {
    const seed = await seedTwoDeals();
    hooks[name] = refuse;
    const r = await merge(seed);
    expect(!r.ok && r.error.id).toBe(ERROR_IDS.DEAL_INPUT_INVALID);
    expect(await reload(seed.first.id)).toEqual(seed.first);
    expect(await reload(seed.second.id)).toEqual(seed.second);
  });
});
