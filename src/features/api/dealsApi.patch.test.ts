import { and, eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { changeLogs, dealFollowers, deals, lostReasons, notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { updateSettings } from "@/features/settings/settingsRepo";
import { makeTestDb } from "@/test/db";
import { patchDeal } from "./dealsApi";
import {
  apiSend,
  errorId,
  MISSING_ID,
  ORDER_KEY,
  SIG,
  seedBoard,
  seedCaller,
  seedDeal,
  seedOrderField,
} from "./dealsApi.test-helpers";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];
type DealRow = typeof deals.$inferSelect;

const CLOSED_AT = new Date("2026-03-01T10:00:00.000Z");

async function setup(db: Db, values: Partial<typeof deals.$inferInsert> = {}) {
  const { userId, token } = await seedCaller(db);
  const board = await seedBoard(db);
  const deal = await seedDeal(db, {
    pipelineId: board.pipelineId,
    stageId: board.first,
    ownerId: userId,
    ...values,
  });
  const patch = (body: unknown, id: string = deal.id): Promise<Response> =>
    patchDeal(db, apiSend(token, "PATCH", body), SIG(), id);
  return { userId, board, deal, patch };
}

async function reload(db: Db, id: string): Promise<DealRow | undefined> {
  const [row] = await db.select().from(deals).where(eq(deals.id, id));
  return row;
}

async function addReason(db: Db): Promise<{ id: string; name: string }> {
  const [row] = await db.insert(lostReasons).values({ name: "Chose a rival" }).returning();
  if (row === undefined) throw new Error("no lost reason");
  return row;
}

describe("PATCH /api/v1/deals/{id} status", () => {
  test.each(["won", "lost"] as const)("open to %s sets its close time", async (status) => {
    await withTestDb(async (db) => {
      const { patch } = await setup(db);
      const res = await patch({ status });
      expect(res.status).toBe(200);
      const body = (await res.json()) as Record<string, unknown>;
      expect(body.status).toBe(status);
      expect(body[`${status}Time`]).toEqual(expect.any(String));
      expect(body[status === "won" ? "lostTime" : "wonTime"]).toBeNull();
    });
  });

  test.each(["won", "lost"] as const)("a repeated %s keeps the close time", async (status) => {
    await withTestDb(async (db) => {
      const { patch } = await setup(db, { status, [`${status}Time`]: CLOSED_AT });
      const res = await patch({ status, value: 11850 });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        status,
        value: "11850.00",
        [`${status}Time`]: CLOSED_AT.toISOString(),
      });
    });
  });

  test("open on an open deal is accepted", async () => {
    await withTestDb(async (db) => {
      const { patch } = await setup(db);
      expect((await patch({ status: "open" })).status).toBe(200);
    });
  });

  test.each([
    ["won", "lost"],
    ["lost", "won"],
    ["won", "open"],
    ["lost", "open"],
  ] as const)("%s to %s answers 409 E_DEAL_021", async (from, to) => {
    await withTestDb(async (db) => {
      const { deal, patch } = await setup(db, { status: from, [`${from}Time`]: CLOSED_AT });
      const res = await patch({ status: to });
      expect(res.status).toBe(409);
      expect(await errorId(res)).toBe("E_DEAL_021");
      expect(await reload(db, deal.id)).toEqual(deal);
    });
  });

  test("lost follows the workspace lost reason rules", async () => {
    await withTestDb(async (db) => {
      const { patch } = await setup(db);
      const reason = await addReason(db);
      await updateSettings(db, { requireLostReason: true }, SIG());
      const missing = await patch({ status: "lost" });
      expect(missing.status).toBe(400);
      expect(await errorId(missing)).toBe("E_DEAL_018");
      const unknown = await patch({ status: "lost", lostReasonId: MISSING_ID });
      expect(unknown.status).toBe(400);
      expect(await errorId(unknown)).toBe("E_DEAL_005");
      const lost = await patch({
        status: "lost",
        lostReasonName: reason.name,
        lostReason: "Price",
      });
      expect(lost.status).toBe(200);
      expect(await lost.json()).toMatchObject({ lostReasonId: reason.id, lostReason: "Price" });
      const uppercase = await patch({ status: "lost", lostReasonId: reason.id.toUpperCase() });
      expect(uppercase.status).toBe(200);
    });
  });

  test("closing a deal is in its change log once, also after a retry", async () => {
    await withTestDb(async (db) => {
      const { userId, deal, patch } = await setup(db);
      await patch({ status: "won" });
      await patch({ status: "won" });
      const logged = await db
        .select({
          oldValue: changeLogs.oldValue,
          newValue: changeLogs.newValue,
          actorId: changeLogs.actorId,
        })
        .from(changeLogs)
        .where(and(eq(changeLogs.entityId, deal.id), eq(changeLogs.field, "status")));
      expect(logged).toEqual([{ oldValue: "open", newValue: "won", actorId: userId }]);
    });
  });
});

describe("PATCH /api/v1/deals/{id} stage and fields", () => {
  test("appends to the bottom of the target stage and closes in the same request", async () => {
    await withTestDb(async (db) => {
      const { userId, board, deal, patch } = await setup(db, {
        stageEnteredAt: CLOSED_AT,
        customFields: { kept: "yes" },
      });
      await seedOrderField(db);
      const last = await seedDeal(db, {
        pipelineId: board.pipelineId,
        stageId: board.second,
        ownerId: userId,
        boardPosition: "7",
      });
      const res = await patch({
        stageId: board.second,
        status: "won",
        value: 11850,
        customFields: { [ORDER_KEY]: "SO-1" },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        stageId: board.second,
        status: "won",
        value: "11850.00",
        customFields: { kept: "yes", [ORDER_KEY]: "SO-1" },
      });
      const after = await reload(db, deal.id);
      expect(Number(after?.boardPosition)).toBeGreaterThan(Number(last.boardPosition));
      expect(after?.stageEnteredAt.getTime()).toBeGreaterThan(CLOSED_AT.getTime());
    });
  });

  test("the current stage keeps the card position and the time in stage, also for an uppercase id", async () => {
    await withTestDb(async (db) => {
      const { board, deal, patch } = await setup(db, {
        stageEnteredAt: CLOSED_AT,
        boardPosition: "3",
      });
      for (const stageId of [board.first, board.first.toUpperCase()]) {
        expect((await patch({ stageId })).status).toBe(200);
        expect(await reload(db, deal.id)).toEqual(deal);
      }
    });
  });

  test("a refused request changes nothing, even after a valid stage move", async () => {
    await withTestDb(async (db) => {
      const { board, deal, patch } = await setup(db, { boardPosition: "3" });
      const other = await seedBoard(db);
      await updateSettings(db, { requireLostReason: true }, SIG());
      await addReason(db);
      const cases: [Record<string, unknown>, number, string][] = [
        [{ stageId: board.second, status: "lost" }, 400, "E_DEAL_018"],
        [{ stageId: board.second, customFields: { nope: "x" } }, 400, "E_CF_003"],
        [{ stageId: board.second, personId: MISSING_ID }, 404, "E_CONTACT_001"],
        [{ stageId: other.first, title: "Moved" }, 400, "E_DEAL_003"],
        [{ stageId: board.second, pipelineId: other.pipelineId }, 400, "E_DEAL_003"],
        [{ stageId: board.first, pipelineId: other.pipelineId }, 400, "E_DEAL_003"],
        [{ pipelineId: other.pipelineId }, 400, "E_DEAL_022"],
      ];
      for (const [body, status, id] of cases) {
        const res = await patch(body);
        expect(res.status, JSON.stringify(body)).toBe(status);
        expect(await errorId(res)).toBe(id);
        expect(await reload(db, deal.id)).toEqual(deal);
      }
      const logged = await db.select().from(changeLogs).where(eq(changeLogs.entityId, deal.id));
      expect(logged).toEqual([]);
    });
  });

  test("a missing, malformed or invisible deal answers 404, a read-only one 403", async () => {
    await withTestDb(async (db) => {
      const { userId, board, deal, patch } = await setup(db, { visibilityLevel: "owner" });
      for (const id of [MISSING_ID, "nope"]) {
        const res = await patch({ title: "B" }, id);
        expect(res.status).toBe(404);
        expect(await errorId(res)).toBe("E_DEAL_001");
      }
      const outsider = await seedCaller(db, { isAdmin: false });
      const asOutsider = (id: string): Promise<Response> =>
        patchDeal(db, apiSend(outsider.token, "PATCH", { title: "B" }), SIG(), id);
      expect((await asOutsider(deal.id)).status).toBe(404);
      const shared = await seedDeal(db, {
        pipelineId: board.pipelineId,
        stageId: board.first,
        ownerId: userId,
      });
      expect((await asOutsider(shared.id)).status).toBe(403);
    });
  });

  test("parallel requests all succeed and the last write wins", async () => {
    const harness = await makeTestDb();
    try {
      const { deal, patch } = await setup(harness.db);
      const titles = ["A", "B", "C", "D", "E", "F"];
      const responses = await Promise.all(titles.map((title) => patch({ title })));
      expect(responses.map((res) => res.status)).toEqual(titles.map(() => 200));
      expect(titles).toContain((await reload(harness.db, deal.id))?.title);
    } finally {
      await harness.close();
    }
  });
});

describe("PATCH /api/v1/deals/{id} notifications", () => {
  async function setupFollowed(db: Db) {
    const context = await setup(db);
    const follower = await seedUser(db);
    await db.insert(dealFollowers).values({ dealId: context.deal.id, userId: follower.id });
    const received = async (): Promise<string[]> => {
      const rows = await db
        .select({ type: notifications.type })
        .from(notifications)
        .where(eq(notifications.userId, follower.id));
      return rows.map((row) => row.type).sort();
    };
    return { ...context, received };
  }

  test("closing and moving notify the follower, and a retry stays quiet", async () => {
    await withTestDb(async (db) => {
      const { board, patch, received } = await setupFollowed(db);
      const body = { stageId: board.second, status: "won", value: 10 };
      await patch(body);
      expect(await received()).toEqual(["deal_followed_update", "deal_won"]);
      expect((await patch(body)).status).toBe(200);
      expect(await received()).toEqual(["deal_followed_update", "deal_won"]);
    });
  });

  test("a field change notifies the follower and a refused request does not", async () => {
    await withTestDb(async (db) => {
      const { patch, received } = await setupFollowed(db);
      await patch({ title: "B", personId: MISSING_ID });
      expect(await received()).toEqual([]);
      await patch({ title: "B" });
      expect(await received()).toEqual(["deal_followed_update"]);
    });
  });
});
