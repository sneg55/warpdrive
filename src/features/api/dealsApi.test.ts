import { count } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { deals, organizations, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createdDealResponse, getDeal, getDeals, patchDeal, postDeals } from "./dealsApi";
import {
  apiGet,
  apiSend,
  DEALS_URL,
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

async function listIds(db: Db, token: string, search = ""): Promise<string[]> {
  const res = await getDeals(db, apiGet(token, `${DEALS_URL}?${search}`), SIG());
  expect(res.status).toBe(200);
  return ((await res.json()) as { id: string }[]).map((deal) => deal.id);
}

describe("deals API scopes", () => {
  test("reads need the read scope and writes need the write scope", async () => {
    await withTestDb(async (db) => {
      const reader = await seedCaller(db, { scopes: ["read"] });
      const writer = await seedCaller(db, { scopes: ["write"] });
      const responses = [
        await getDeals(db, apiGet(writer.token), SIG()),
        await getDeal(db, apiGet(writer.token), SIG(), MISSING_ID),
        await postDeals(db, apiSend(reader.token, "POST", {}), SIG()),
        await patchDeal(db, apiSend(reader.token, "PATCH", {}), SIG(), MISSING_ID),
      ];
      for (const res of responses) {
        expect(res.status).toBe(403);
        expect(await errorId(res)).toBe("E_API_003");
      }
    });
  });
});

describe("GET /api/v1/deals", () => {
  test("filters by person, organization and status", async () => {
    await withTestDb(async (db) => {
      const { userId: ownerId, token } = await seedCaller(db);
      const { pipelineId, first: stageId } = await seedBoard(db);
      const contact = { name: "Jane", ownerId, visibilityLevel: "all" as const };
      const [person] = await db.insert(persons).values(contact).returning();
      const [org] = await db.insert(organizations).values(contact).returning();
      const base = { pipelineId, stageId, ownerId };
      const byPerson = await seedDeal(db, { ...base, personId: person?.id });
      const byOrg = await seedDeal(db, { ...base, orgId: org?.id, status: "won" });
      expect(await listIds(db, token, `personId=${person?.id}`)).toEqual([byPerson.id]);
      expect(await listIds(db, token, `orgId=${org?.id}`)).toEqual([byOrg.id]);
      expect(await listIds(db, token, "status=won")).toEqual([byOrg.id]);
      expect(await listIds(db, token, `personId=${person?.id}&status=won`)).toEqual([]);
    });
  });

  test("pages newest first and breaks creation time ties by id", async () => {
    await withTestDb(async (db) => {
      const { userId: ownerId, token } = await seedCaller(db);
      const { pipelineId, first: stageId } = await seedBoard(db);
      const base = { pipelineId, stageId, ownerId };
      const older = await seedDeal(db, { ...base, createdAt: new Date("2026-01-01T00:00:00Z") });
      const tied: string[] = [];
      for (let i = 0; i < 4; i++) {
        tied.push(
          (await seedDeal(db, { ...base, createdAt: new Date("2026-02-01T00:00:00Z") })).id,
        );
      }
      const expected = [...tied.sort().reverse(), older.id];
      expect(await listIds(db, token)).toEqual(expected);
      expect(await listIds(db, token, "start=1&limit=2")).toEqual(expected.slice(1, 3));
    });
  });

  test("leaves out invisible, deleted and archived deals", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db, { isAdmin: false });
      const ownerId = (await seedUser(db)).id;
      const { pipelineId, first: stageId } = await seedBoard(db);
      const base = { pipelineId, stageId, ownerId };
      const visible = await seedDeal(db, base);
      const hidden = await seedDeal(db, { ...base, visibilityLevel: "owner" });
      const deleted = await seedDeal(db, { ...base, deletedAt: new Date() });
      const archived = await seedDeal(db, { ...base, archivedAt: new Date() });
      expect(await listIds(db, token)).toEqual([visible.id]);
      for (const id of [hidden.id, deleted.id, MISSING_ID, "nope"]) {
        const res = await getDeal(db, apiGet(token), SIG(), id);
        expect(res.status).toBe(404);
        expect(await errorId(res)).toBe("E_DEAL_001");
      }
      expect((await getDeal(db, apiGet(token), SIG(), archived.id)).status).toBe(200);
    });
  });

  test("a custom field filter matches exactly and returns every deal sharing the value", async () => {
    await withTestDb(async (db) => {
      const { userId: ownerId, token } = await seedCaller(db);
      const { pipelineId, first: stageId } = await seedBoard(db);
      await seedOrderField(db);
      await seedOrderField(db, { key: "status", name: "Status" });
      const withFields = (customFields: Record<string, unknown>) =>
        seedDeal(db, { pipelineId, stageId, ownerId, customFields });
      const a = await withFields({ [ORDER_KEY]: "SO-1", status: "sent" });
      const b = await withFields({ [ORDER_KEY]: "SO-1" });
      await withFields({ [ORDER_KEY]: "so-1" });
      await withFields({ [ORDER_KEY]: "SO-12" });
      const shared = await listIds(db, token, `customFields.${ORDER_KEY}=SO-1`);
      expect(shared.sort()).toEqual([a.id, b.id].sort());
      expect(
        await listIds(db, token, `customFields.${ORDER_KEY}=SO-1&customFields.status=sent`),
      ).toEqual([a.id]);
    });
  });

  test("a filter that cannot be applied answers 400 E_API_005", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db);
      await seedOrderField(db);
      await seedOrderField(db, { key: "old", name: "Old", archivedAt: new Date() });
      await seedOrderField(db, { key: "notes", name: "Notes", type: "large_text" });
      await seedOrderField(db, { key: "person_only", name: "P", targetEntity: "person" });
      for (const search of [
        `${ORDER_KEY}=SO-1`,
        "customFields.=x",
        "customFields.missing=x",
        "customFields.old=x",
        "customFields.notes=x",
        "customFields.person_only=x",
        `customFields.${ORDER_KEY}=`,
        `customFields.${ORDER_KEY}=a&customFields.${ORDER_KEY}=b`,
      ]) {
        const res = await getDeals(db, apiGet(token, `${DEALS_URL}?${search}`), SIG());
        expect(res.status, search).toBe(400);
        expect(await errorId(res)).toBe("E_API_005");
      }
    });
  });
});

describe("POST /api/v1/deals", () => {
  test("creates an open deal owned by the token's user", async () => {
    await withTestDb(async (db) => {
      const { userId, token } = await seedCaller(db);
      const { pipelineId, first: stageId } = await seedBoard(db);
      await seedOrderField(db);
      const body = {
        title: "Acme retrofit",
        pipelineId,
        stageId,
        value: 12000,
        expectedCloseDate: "2027-01-31",
        customFields: { [ORDER_KEY]: "SO-1" },
      };
      const res = await postDeals(db, apiSend(token, "POST", body), SIG());
      expect(res.status).toBe(201);
      const created = (await res.json()) as { id: string };
      expect(created).toMatchObject({
        ...body,
        value: "12000.00",
        status: "open",
        ownerId: userId,
      });
      const read = await getDeal(db, apiGet(token), SIG(), created.id);
      expect(await read.json()).toEqual(created);
    });
  });

  test("answers { created: true } when the user cannot see the new deal", async () => {
    await withTestDb(async (db) => {
      const { userId: ownerId } = await seedCaller(db);
      const { pipelineId, first: stageId } = await seedBoard(db);
      const deal = await seedDeal(db, { pipelineId, stageId, ownerId });
      const res = createdDealResponse({ deal, visible: false });
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual({ created: true });
    });
  });

  test("refuses bad input and writes nothing", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db);
      const { pipelineId, first: stageId } = await seedBoard(db);
      const other = await seedBoard(db);
      await seedOrderField(db);
      const valid = { title: "A", pipelineId, stageId };
      const cases: [Record<string, unknown>, number, string][] = [
        [{ ...valid, title: "" }, 400, "E_DEAL_022"],
        [{ ...valid, status: "won" }, 400, "E_DEAL_022"],
        [{ ...valid, stageId: other.first }, 400, "E_DEAL_003"],
        [{ ...valid, pipelineId: MISSING_ID }, 400, "E_DEAL_003"],
        [{ ...valid, personId: MISSING_ID }, 404, "E_DEAL_001"],
        [{ ...valid, customFields: { odoo_oder_id: "SO-1" } }, 400, "E_CF_003"],
        [{ ...valid, customFields: { [ORDER_KEY]: 7 } }, 400, "E_CF_003"],
      ];
      for (const [body, status, id] of cases) {
        const res = await postDeals(db, apiSend(token, "POST", body), SIG());
        expect(res.status, JSON.stringify(body)).toBe(status);
        expect(await errorId(res)).toBe(id);
      }
      expect(await db.select({ n: count() }).from(deals)).toEqual([{ n: 0 }]);
    });
  });

  test("a user without the deal creation right gets 403", async () => {
    await withTestDb(async (db) => {
      const { token } = await seedCaller(db, { isAdmin: false });
      const { pipelineId, first: stageId } = await seedBoard(db);
      const res = await postDeals(
        db,
        apiSend(token, "POST", { title: "A", pipelineId, stageId }),
        SIG(),
      );
      expect(res.status).toBe(403);
    });
  });
});
