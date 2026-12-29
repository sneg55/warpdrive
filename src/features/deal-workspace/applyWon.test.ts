import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { changeLogs, dealFollowers, deals } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { withLoggedTestDb } from "@/db/testing/queryLog";
import { adminSession } from "@/features/deals/dealMove.test-helpers";
import { setupDeal } from "@/features/deals/dealUpdate.test-helpers";
import { makeTestDb } from "@/test/db";
import { someoneWaitsForALock } from "@/test/lockWaits";
import type { DealHooks } from "@/types/extensionDealHooks";
import { err, ok } from "@/types/result";
import { applyWon } from "./applyWon";
import { markWon } from "./wonLost";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const hooks = vi.hoisted((): DealHooks => ({}));
vi.mock("@/extensions/server/dealHooks", () => ({ dealHooks: hooks }));

const sig = (): AbortSignal => new AbortController().signal;

async function reload(db: Db, id: string) {
  const [row] = await db.select().from(deals).where(eq(deals.id, id));
  return row;
}

beforeEach(() => {
  delete hooks.won;
  delete hooks.afterWon;
});

describe("applyWon", () => {
  it("lets an extension win a deal in its own transaction, at a given time, under its own origin", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      const wonTime = new Date("2026-02-03T04:05:06.000Z");
      const won = vi.fn<NonNullable<DealHooks["won"]>>(() => Promise.resolve(ok(undefined)));
      hooks.won = won;
      hooks.afterWon = vi.fn(() => Promise.resolve());
      const r = await db.transaction((tx) =>
        applyWon(tx, deal.id, { actorId: u.id, wonTime, origin: "extension" }, sig()),
      );
      expect(r.ok && r.value?.after.wonTime).toEqual(wonTime);
      expect(won.mock.calls[0]?.[1].origin).toBe("extension");
      expect(hooks.afterWon).not.toHaveBeenCalled();
    });
  });

  it("undoes its own writes when the hook refuses, even if the caller returns the refusal", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      hooks.won = () =>
        Promise.resolve(err(new AppError(ERROR_IDS.DEAL_INPUT_INVALID, "refused by hook")));
      const before = await reload(db, deal.id);
      const r = await db.transaction((tx) =>
        applyWon(tx, deal.id, { actorId: u.id, wonTime: new Date(), origin: "extension" }, sig()),
      );
      expect(!r.ok && r.error.id).toBe(ERROR_IDS.DEAL_INPUT_INVALID);
      expect(await reload(db, deal.id)).toEqual(before);
      const log = await db.select().from(changeLogs).where(eq(changeLogs.field, "status"));
      expect(log).toEqual([]);
    });
  });

  it("takes the previous status from the row once a concurrent change has committed", async () => {
    const h = await makeTestDb();
    try {
      const { u, deal } = await setupDeal(h.db);
      const won = vi.fn<NonNullable<DealHooks["won"]>>(() => Promise.resolve(ok(undefined)));
      hooks.won = won;
      const args = { actorId: u.id, wonTime: new Date(), origin: "extension" } as const;
      const winning = await h.db.transaction(async (other) => {
        await other.update(deals).set({ status: "lost" }).where(eq(deals.id, deal.id));
        const pending = applyWon(h.db, deal.id, args, sig());
        await someoneWaitsForALock(h.pool);
        return { pending };
      });
      const r = await winning.pending;
      expect(won.mock.calls[0]?.[1].previousStatus).toBe("lost");
      expect(r.ok && r.value?.before.status).toBe("lost");
      const log = await h.db.select().from(changeLogs).where(eq(changeLogs.field, "status"));
      expect(log.map((entry) => entry.oldValue)).toEqual(["lost"]);
    } finally {
      await h.close();
    }
  });

  it("lets another transaction link a record to the deal while the win is still open", async () => {
    const h = await makeTestDb();
    try {
      const { u, deal } = await setupDeal(h.db);
      const args = { actorId: u.id, wonTime: new Date(), origin: "extension" } as const;
      await h.db.transaction(async (tx) => {
        await applyWon(tx, deal.id, args, sig());
        await h.db.transaction(async (other) => {
          await other.execute(sql`SET LOCAL lock_timeout = '1s'`);
          await other.insert(dealFollowers).values({ dealId: deal.id, userId: u.id });
        });
      });
      expect(await h.db.select().from(dealFollowers)).toHaveLength(1);
    } finally {
      await h.close();
    }
  });

  it("leaves a deleted deal alone and fires no hook", async () => {
    await withTestDb(async (db) => {
      const { u, deal } = await setupDeal(db);
      await db.update(deals).set({ deletedAt: new Date() }).where(eq(deals.id, deal.id));
      const deleted = await reload(db, deal.id);
      hooks.won = vi.fn(() => Promise.resolve(ok(undefined)));
      const args = { actorId: u.id, wonTime: new Date(), origin: "extension" } as const;
      expect(await applyWon(db, deal.id, args, sig())).toEqual({ ok: true, value: null });
      expect(hooks.won).not.toHaveBeenCalled();
      expect(await reload(db, deal.id)).toEqual(deleted);
    });
  });

  it("sends nothing to the database when the caller has already aborted", async () => {
    await withLoggedTestDb(async (db, _params, queries) => {
      const { u, deal } = await setupDeal(db);
      queries.length = 0;
      const args = { actorId: u.id, wonTime: new Date(), origin: "extension" } as const;
      await expect(applyWon(db, deal.id, args, AbortSignal.abort())).rejects.toThrow("aborted");
      expect(queries).toEqual([]);
    });
  });

  it("does not take the lock when the caller aborts while the transaction opens", async () => {
    await withLoggedTestDb(async (db, _params, queries) => {
      const { u, deal } = await setupDeal(db);
      const caller = new AbortController();
      const open = db.transaction.bind(db);
      vi.spyOn(db, "transaction").mockImplementation((run, config) =>
        open((tx) => {
          caller.abort();
          return run(tx);
        }, config),
      );
      queries.length = 0;
      const args = { actorId: u.id, wonTime: new Date(), origin: "extension" } as const;
      await expect(applyWon(db, deal.id, args, caller.signal)).rejects.toThrow("aborted");
      expect(queries).toEqual(["begin", "rollback"]);
    });
  });
});

it("markWon reports a deal deleted while it waited as not found", async () => {
  const h = await makeTestDb();
  try {
    const { u, deal } = await setupDeal(h.db);
    const winning = await h.db.transaction(async (other) => {
      await other.update(deals).set({ deletedAt: new Date() }).where(eq(deals.id, deal.id));
      const pending = markWon(h.db, adminSession(u.id), deal.id, sig());
      await someoneWaitsForALock(h.pool);
      return { pending };
    });
    const r = await winning.pending;
    expect(!r.ok && r.error.id).toBe(ERROR_IDS.DEAL_NOT_FOUND);
  } finally {
    await h.close();
  }
});
