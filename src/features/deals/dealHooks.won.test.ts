import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { changeLogs, deals } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { withLoggedTestDb } from "@/db/testing/queryLog";
import { markWon } from "@/features/deal-workspace/wonLost";
import type { DealHooks } from "@/types/extensionDealHooks";
import { err, ok } from "@/types/result";
import { adminSession } from "./dealMove.test-helpers";
import { updateDeal } from "./dealUpdate";
import { setupDeal } from "./dealUpdate.test-helpers";
import { patchDealAtomically } from "./patchDeal";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];
type Setup = Awaited<ReturnType<typeof setupDeal>>;

const hooks = vi.hoisted((): DealHooks => ({}));
vi.mock("@/extensions/server/dealHooks", () => ({ dealHooks: hooks }));

const sig = (): AbortSignal => new AbortController().signal;

const WAYS_TO_WIN = [
  [
    "markWon",
    async (db: Db, { u, deal }: Setup, signal = sig()) =>
      markWon(db, adminSession(u.id), deal.id, signal),
  ],
  [
    "updateDeal",
    async (db: Db, { u, deal }: Setup, signal = sig()) =>
      updateDeal(
        db,
        adminSession(u.id),
        { dealId: deal.id, expectedUpdatedAt: deal.updatedAt.toISOString(), status: "won" },
        signal,
      ),
  ],
  [
    "patchDealAtomically",
    async (db: Db, { u, deal }: Setup, signal = sig()) => {
      const patched = await patchDealAtomically(
        db,
        adminSession(u.id),
        deal.id,
        { status: "won" },
        signal,
      );
      return patched.ok ? ok(patched.value.after) : patched;
    },
  ],
] as const;

async function reload(db: Db, id: string) {
  const [row] = await db.select().from(deals).where(eq(deals.id, id));
  return row;
}

beforeEach(() => {
  delete hooks.won;
  delete hooks.afterWon;
});

describe.each(WAYS_TO_WIN)("won hooks through %s", (_name, win) => {
  it("runs the won hook with the won row, inside the transaction", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      const won = vi.fn<NonNullable<DealHooks["won"]>>(async (tx, event) => {
        await tx.update(deals).set({ title: "Set by hook" }).where(eq(deals.id, event.deal.id));
        return ok(undefined);
      });
      hooks.won = won;
      expect((await win(db, setup)).ok).toBe(true);
      expect(won).toHaveBeenCalledTimes(1);
      expect(won.mock.calls[0]?.[1]).toMatchObject({
        deal: { id: setup.deal.id, status: "won", wonTime: expect.any(Date) },
        previousStatus: "open",
        actorId: setup.u.id,
        origin: "user",
      });
      expect((await reload(db, setup.deal.id))?.title).toBe("Set by hook");
    });
  });

  it("returns the row the won hook left, and hands it to afterWon", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      const seen: unknown[] = [];
      hooks.won = async (tx, event) => {
        await tx
          .update(deals)
          .set({ title: "Set by hook", updatedAt: new Date("2030-01-01T00:00:00.000Z") })
          .where(eq(deals.id, event.deal.id));
        return ok(undefined);
      };
      hooks.afterWon = (_db, event) => {
        seen.push(event.deal);
        return Promise.resolve();
      };
      const r = await win(db, setup);
      const stored = await reload(db, setup.deal.id);
      expect(stored?.title).toBe("Set by hook");
      expect(r.ok && r.value).toEqual(stored);
      expect(seen).toEqual([stored]);
    });
  });

  it("lets afterWon finish when the caller goes away after the win is saved", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const caller = new AbortController();
      const aborted: boolean[] = [];
      hooks.afterWon = (_db, _event, signal) => {
        aborted.push(signal.aborted);
        caller.abort();
        aborted.push(signal.aborted);
        return Promise.resolve();
      };
      expect((await win(db, setup, caller.signal)).ok).toBe(true);
      expect(aborted).toEqual([false, false]);
      expect((await reload(db, setup.deal.id))?.status).toBe("won");
      warn.mockRestore();
    });
  });

  it("a refusing won hook rolls back the win and its history", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      hooks.won = () =>
        Promise.resolve(err(new AppError(ERROR_IDS.DEAL_INPUT_INVALID, "refused by hook")));
      hooks.afterWon = vi.fn(() => Promise.resolve());
      const before = await reload(db, setup.deal.id);
      const r = await win(db, setup);
      expect(!r.ok && r.error.id).toBe(ERROR_IDS.DEAL_INPUT_INVALID);
      expect(await reload(db, setup.deal.id)).toEqual(before);
      const log = await db.select().from(changeLogs).where(eq(changeLogs.field, "status"));
      expect(log).toEqual([]);
      expect(hooks.afterWon).not.toHaveBeenCalled();
    });
  });

  it("a throwing won hook rolls back the win", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      hooks.won = () => Promise.reject(new Error("hook crashed"));
      await expect(win(db, setup)).rejects.toThrow("hook crashed");
      expect((await reload(db, setup.deal.id))?.status).toBe("open");
    });
  });

  it("runs afterWon once the win is visible outside the transaction", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      const seen: (string | undefined)[] = [];
      hooks.afterWon = async (_db, event) => {
        seen.push((await reload(db, event.deal.id))?.status);
      };
      expect((await win(db, setup)).ok).toBe(true);
      expect(seen).toEqual(["won"]);
    });
  });

  it("a failing afterWon never fails the win", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      hooks.afterWon = () => Promise.reject(new Error("mail is down"));
      expect((await win(db, setup)).ok).toBe(true);
      expect((await reload(db, setup.deal.id))?.status).toBe("won");
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
    });
  });
});

it.each(WAYS_TO_WIN)("%s reads no deal back when no hook is installed", async (_name, win) => {
  await withLoggedTestDb(async (db, _params, queries) => {
    const setup = await setupDeal(db);
    expect((await win(db, setup)).ok).toBe(true);
    const readBack = 'from "deals" where "deals"."id" = $1';
    expect(queries.filter((q) => q.startsWith("select") && q.endsWith(readBack))).toEqual([]);
  });
});

describe("won hooks only fire on a transition", () => {
  it("ignores a repeated win and an edit of a won deal", async () => {
    await withTestDb(async (db) => {
      const setup = await setupDeal(db);
      const won = await markWon(db, adminSession(setup.u.id), setup.deal.id, sig());
      if (!won.ok) throw won.error;
      hooks.won = vi.fn(() => Promise.resolve(ok(undefined)));
      hooks.afterWon = vi.fn(() => Promise.resolve());
      await markWon(db, adminSession(setup.u.id), setup.deal.id, sig());
      const edited = await updateDeal(
        db,
        adminSession(setup.u.id),
        {
          dealId: setup.deal.id,
          expectedUpdatedAt: won.value.updatedAt.toISOString(),
          status: "won",
          title: "Renamed",
        },
        sig(),
      );
      expect(edited.ok).toBe(true);
      expect(hooks.won).not.toHaveBeenCalled();
      expect(hooks.afterWon).not.toHaveBeenCalled();
    });
  });
});
