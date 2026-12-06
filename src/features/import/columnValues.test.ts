import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { importBatches, importRows } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { withLoggedTestDb } from "@/db/testing/queryLog";
import { hydrateActor } from "@/server/hydrateActor";
import { type ColumnValuesInput, distinctColumnValues } from "./columnValues";
import { toImportActor } from "./importActor";

async function actorFor(db: Db, userId: string) {
  return toImportActor((await hydrateActor(db, userId, AbortSignal.timeout(5000)))!);
}

async function seedBatch(db: Db, ownerId: string, cells: string[]): Promise<string> {
  const [b] = await db
    .insert(importBatches)
    .values({
      targetEntity: "person",
      filename: "c.csv",
      status: "mapping_ready",
      headers: ["Name", "Tier"],
      totalRows: cells.length,
      createdBy: ownerId,
    })
    .returning();
  await db.insert(importRows).values(
    cells.map((tier, i) => ({
      batchId: b!.id,
      rowNumber: i + 1,
      raw: { Name: `P${i}`, Tier: tier },
      status: "pending" as const,
    })),
  );
  return b!.id;
}

async function valuesOf(
  db: Db,
  userId: string,
  input: ColumnValuesInput,
  signal: AbortSignal = AbortSignal.timeout(5000),
) {
  return distinctColumnValues(db, await actorFor(db, userId), input, signal);
}

const SINGLE = { header: "Tier", limit: 10, splitMultiOption: false };

describe("distinctColumnValues", () => {
  it("returns each distinct non-empty value once, in the order the file first names it", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const cells = ["Gold", "", "Silver", " Gold ", "  ", "Bronze"];
      const batchId = await seedBatch(db, user.id, cells);
      expect(await valuesOf(db, user.id, { ...SINGLE, batchId })).toEqual({
        ok: true,
        value: { values: ["Gold", "Silver", "Bronze"], truncated: false },
      });
    });
  });

  it("stops at the limit and says the list was cut short", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id, ["A", "B", "C"]);
      expect(await valuesOf(db, user.id, { ...SINGLE, batchId, limit: 2 })).toEqual({
        ok: true,
        value: { values: ["A", "B"], truncated: true },
      });
      expect(await valuesOf(db, user.id, { ...SINGLE, batchId, limit: 3 })).toEqual({
        ok: true,
        value: { values: ["A", "B", "C"], truncated: false },
      });
    });
  });

  it("splits multi-option cells into labels before counting them against the limit", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id, ["A, B", "B,A", "A", "C,,"]);
      const input = { ...SINGLE, batchId, limit: 3, splitMultiOption: true };
      expect(await valuesOf(db, user.id, input)).toEqual({
        ok: true,
        value: { values: ["A", "B", "C"], truncated: false },
      });
    });
  });

  it("says a split label list was cut short", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id, ["A,B,C"]);
      const input = { ...SINGLE, batchId, limit: 2, splitMultiOption: true };
      expect(await valuesOf(db, user.id, input)).toEqual({
        ok: true,
        value: { values: ["A", "B"], truncated: true },
      });
    });
  });

  it("refuses a column the batch does not have", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id, ["A"]);
      const r = await valuesOf(db, user.id, { ...SINGLE, batchId, header: "Secret" });
      expect(r.ok === false && r.error.id).toBe(ERROR_IDS.IMPORT_COLUMN_UNKNOWN);
    });
  });

  it("hides another user's batch", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const other = await seedUser(db);
      const batchId = await seedBatch(db, owner.id, ["A"]);
      const r = await valuesOf(db, other.id, { ...SINGLE, batchId });
      expect(r.ok === false && r.error.id).toBe(ERROR_IDS.IMPORT_BATCH_NOT_FOUND);
    });
  });

  it("does not scan the rows once the request is aborted while the batch loads", async () => {
    await withLoggedTestDb(async (db, _params, queries) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id, ["A"]);
      const actor = await actorFor(db, user.id);
      const controller = new AbortController();
      const check = controller.signal.throwIfAborted.bind(controller.signal);
      controller.signal.throwIfAborted = () => {
        check();
        controller.abort();
      };
      queries.length = 0;
      await expect(
        distinctColumnValues(db, actor, { ...SINGLE, batchId }, controller.signal),
      ).rejects.toThrow();
      expect(queries.some((q) => q.includes("import_rows"))).toBe(false);
    });
  });
});
