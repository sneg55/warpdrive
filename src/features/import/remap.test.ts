import { and, eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { importBatches, importRows } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createBatch, setMapping, validateBatch } from "./batch";
import type { ImportActor } from "./commit";
import type { ColumnMappingInput } from "./schemas";

function adminActorFor(id: string): ImportActor {
  return {
    id,
    type: "admin",
    isActive: true,
    groupIds: new Set<string>(),
    primaryVisibilityGroupId: null,
    flags: new Set(),
  };
}

const ROWS = [
  { Name: "Vera", "First name": "", "Pipedrive ID": "1001" },
  { Name: "", "First name": "Omar", "Pipedrive ID": "12345" },
];

const MAPPING_NAME: ColumnMappingInput = {
  dedupMode: "skip",
  columns: {
    Name: { field: "name", isCustom: false, key: "" },
    "Pipedrive ID": { field: "pipedriveId", isCustom: false, key: "" },
  },
};

const MAPPING_FIRST_NAME: ColumnMappingInput = {
  dedupMode: "skip",
  columns: {
    "First name": { field: "firstName", isCustom: false, key: "" },
    "Pipedrive ID": { field: "pipedriveId", isCustom: false, key: "" },
  },
};

async function readyBatchWith(db: Parameters<Parameters<typeof withTestDb>[0]>[0]) {
  const user = await seedUser(db);
  const actor = adminActorFor(user.id);
  const signal = new AbortController().signal;
  const created = await createBatch(
    db,
    actor,
    { targetEntity: "person", filename: "pipedrive.csv", rows: ROWS },
    signal,
  );
  if (created.ok === false) throw new Error(`createBatch failed: ${created.error.id}`);
  const { batchId } = created.value;
  await db.update(importBatches).set({ source: "pipedrive" }).where(eq(importBatches.id, batchId));
  await setMapping(db, actor, batchId, MAPPING_NAME, signal);
  const validated = await validateBatch(db, actor, batchId, signal);
  if (validated.ok === false) throw new Error(`validateBatch failed: ${validated.error.id}`);
  return { actor, signal, batchId, counts: validated.value };
}

function rowAt(db: Parameters<Parameters<typeof withTestDb>[0]>[0], batchId: string, n: number) {
  return db
    .select()
    .from(importRows)
    .where(and(eq(importRows.batchId, batchId), eq(importRows.rowNumber, n)))
    .then((rows) => rows[0]);
}

it("remapping a ready batch returns it to mapping_ready and resets every row to pending", async () => {
  await withTestDb(async (db) => {
    const { actor, signal, batchId, counts } = await readyBatchWith(db);
    expect(counts).toEqual({ valid: 1, invalid: 1 });

    const remap = await setMapping(db, actor, batchId, MAPPING_FIRST_NAME, signal);
    expect(remap.ok).toBe(true);

    const [batch] = await db.select().from(importBatches).where(eq(importBatches.id, batchId));
    expect(batch?.status).toBe("mapping_ready");

    const rows = await db.select().from(importRows).where(eq(importRows.batchId, batchId));
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.status).toBe("pending");
      expect(row.mapped).toBeNull();
      expect(row.errors).toEqual([]);
    }
  });
});

it("re-validation after a remap flips row validity in both directions", async () => {
  await withTestDb(async (db) => {
    const { actor, signal, batchId } = await readyBatchWith(db);
    const before1 = await rowAt(db, batchId, 1);
    const before2 = await rowAt(db, batchId, 2);
    expect(before1?.status).toBe("valid");
    expect(before2?.status).toBe("invalid");

    const remap = await setMapping(db, actor, batchId, MAPPING_FIRST_NAME, signal);
    expect(remap.ok).toBe(true);
    const revalidated = await validateBatch(db, actor, batchId, signal);
    expect(revalidated.ok).toBe(true);
    if (revalidated.ok === true) {
      expect(revalidated.value).toEqual({ valid: 1, invalid: 1 });
    }

    const after1 = await rowAt(db, batchId, 1);
    const after2 = await rowAt(db, batchId, 2);
    expect(after1?.status).toBe("invalid");
    expect(after2?.status).toBe("valid");

    const [batch] = await db.select().from(importBatches).where(eq(importBatches.id, batchId));
    expect(batch?.status).toBe("ready");
    expect(batch?.validRows).toBe(1);
    expect(batch?.errorRows).toBe(1);
  });
});

it("remapping a mapping_ready batch keeps the pending rows and validates as usual", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const actor = adminActorFor(user.id);
    const signal = new AbortController().signal;
    const created = await createBatch(
      db,
      actor,
      { targetEntity: "person", filename: "pipedrive.csv", rows: ROWS },
      signal,
    );
    if (created.ok === false) throw new Error(`createBatch failed: ${created.error.id}`);
    const { batchId } = created.value;
    await db
      .update(importBatches)
      .set({ source: "pipedrive", status: "mapping_ready" })
      .where(eq(importBatches.id, batchId));

    const first = await setMapping(db, actor, batchId, MAPPING_NAME, signal);
    expect(first.ok).toBe(true);
    const second = await setMapping(db, actor, batchId, MAPPING_FIRST_NAME, signal);
    expect(second.ok).toBe(true);

    const [batch] = await db.select().from(importBatches).where(eq(importBatches.id, batchId));
    expect(batch?.status).toBe("mapping_ready");

    const rows = await db.select().from(importRows).where(eq(importRows.batchId, batchId));
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.status).toBe("pending");
      expect(row.mapped).toBeNull();
      expect(row.errors).toEqual([]);
    }

    const validated = await validateBatch(db, actor, batchId, signal);
    expect(validated.ok).toBe(true);
    if (validated.ok === true) {
      expect(validated.value).toEqual({ valid: 1, invalid: 1 });
    }
  });
});
