import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import type { Db } from "@/db/client";
import { importBatches, importRows } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { HydratedActor } from "@/server/hydrateActor";
import { createCaller } from "@/server/trpc/root";

function callerAs(db: Db, userId: string, flags: PermissionFlagKey[], signal?: AbortSignal) {
  const actor: HydratedActor = {
    id: userId,
    type: "regular",
    isActive: true,
    name: "Test User",
    email: "test@example.com",
    avatarUrl: null,
    flags: new Set(flags),
    groupIds: new Set<string>(),
  };
  return createCaller({ db, session: { userId, sessionId: "test-session" }, actor }, { signal });
}

async function seedBatch(db: Db, ownerId: string): Promise<string> {
  const [b] = await db
    .insert(importBatches)
    .values({
      targetEntity: "person",
      filename: "c.csv",
      status: "mapping_ready",
      headers: ["Tier"],
      totalRows: 2,
      createdBy: ownerId,
    })
    .returning();
  await db.insert(importRows).values([
    { batchId: b!.id, rowNumber: 1, raw: { Tier: "Gold" }, status: "pending" },
    { batchId: b!.id, rowNumber: 2, raw: { Tier: "Silver" }, status: "pending" },
  ]);
  return b!.id;
}

describe("import.columnValues", () => {
  it("returns the column's distinct values to a user who may create fields", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id);
      const caller = callerAs(db, user.id, ["data.import", "metadata.manage"]);
      await expect(
        caller.import.columnValues({ batchId, header: "Tier", splitMultiOption: false }),
      ).resolves.toEqual({ values: ["Gold", "Silver"], truncated: false });
    });
  });

  it("refuses a user who may import but may not create fields", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id);
      const caller = callerAs(db, user.id, ["data.import"]);
      await expect(
        caller.import.columnValues({ batchId, header: "Tier", splitMultiOption: false }),
      ).rejects.toMatchObject({
        code: "FORBIDDEN",
        cause: { denial: { kind: "flag", flag: "metadata.manage" } },
      });
    });
  });

  it("names data.import when the user may not import at all", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const caller = callerAs(db, user.id, []);
      await expect(caller.import.listBatches()).rejects.toMatchObject({
        code: "FORBIDDEN",
        cause: { denial: { kind: "flag", flag: "data.import" } },
      });
    });
  });

  it("answers a column the batch does not have as a bad request", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id);
      const caller = callerAs(db, user.id, ["data.import", "metadata.manage"]);
      await expect(
        caller.import.columnValues({ batchId, header: "Secret", splitMultiOption: false }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST", message: ERROR_IDS.IMPORT_COLUMN_UNKNOWN });
    });
  });

  it("stops when the request that asked is aborted", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const batchId = await seedBatch(db, user.id);
      const aborted = AbortSignal.abort();
      const caller = callerAs(db, user.id, ["data.import", "metadata.manage"], aborted);
      await expect(
        caller.import.columnValues({ batchId, header: "Tier", splitMultiOption: false }),
      ).rejects.toThrow();
    });
  });
});
