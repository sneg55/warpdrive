import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { eq } from "drizzle-orm";
import type { Pool } from "pg";
import { expect, test } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deals, leads, permissionSets, users } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { buildAppContext } from "@/server/actorContext";
import { hydrateActor } from "@/server/hydrateActor";
import { someoneWaitsForALock } from "@/test/lockWaits";
import { registerWriteTools } from "./writes";

async function creatorTools(db: Parameters<typeof seedUser>[0]) {
  const [set] = await db
    .insert(permissionSets)
    .values({
      name: `ps-${Math.random().toString(36).slice(2)}`,
      flags: {
        "deal.create": true,
        "deal.changeOwner_any": true,
      },
    })
    .returning();
  const creator = await seedUser(db, { permissionSetId: set?.id });
  const target = await seedUser(db);
  const actor = await hydrateActor(db, creator.id, AbortSignal.timeout(5_000));
  if (actor === null) throw new Error("hydrate failed");
  const server = new McpServer({ name: "write-tools-test", version: "1.0.0" });
  const tools = registerWriteTools(server, () => buildAppContext(db, actor, `mcp:`), db);
  return { tools, creator, target };
}

function text(result: { content: Array<{ type: string; text?: string }> }): string {
  return result.content.map((c) => c.text ?? "").join("");
}

test("create_deal assigned to an unmanaged user returns success without the record", async () => {
  await withTestDb(async (db) => {
    const { tools, target } = await creatorTools(db);
    const seeded = await seedPipelineWithStages(db, ["Open"]);
    const result = await tools.invoke("create_deal", {
      title: "Handed away deal",
      pipelineId: seeded.pipeline.id,
      stageId: seeded.stages[0]!.id,
      ownerId: target.id,
    });
    expect(result.isError).not.toBe(true);
    const [row] = await db.select().from(deals).where(eq(deals.title, "Handed away deal"));
    expect(row?.ownerId).toBe(target.id);
    expect(text(result)).not.toContain(row?.id ?? "missing");
    expect(text(result)).not.toContain("Handed away deal");
  });
});

test("create_deal keeping ownership still returns the record", async () => {
  await withTestDb(async (db) => {
    const { tools } = await creatorTools(db);
    const seeded = await seedPipelineWithStages(db, ["Open"]);
    const result = await tools.invoke("create_deal", {
      title: "Own deal",
      pipelineId: seeded.pipeline.id,
      stageId: seeded.stages[0]!.id,
    });
    const [row] = await db.select().from(deals).where(eq(deals.title, "Own deal"));
    expect(text(result)).toContain(row?.id ?? "missing");
  });
});

test("create_lead assigned to an unmanaged user returns success without the record", async () => {
  await withTestDb(async (db) => {
    const { tools, target } = await creatorTools(db);
    const result = await tools.invoke("create_lead", {
      title: "Handed away lead",
      ownerId: target.id,
    });
    expect(result.isError).not.toBe(true);
    const [row] = await db.select().from(leads).where(eq(leads.title, "Handed away lead"));
    expect(row?.ownerId).toBe(target.id);
    expect(text(result)).not.toContain(row?.id ?? "missing");
    expect(text(result)).not.toContain("Handed away lead");
  });
});

test("create_lead keeping ownership still returns the record", async () => {
  await withTestDb(async (db) => {
    const { tools } = await creatorTools(db);
    const result = await tools.invoke("create_lead", { title: "Own lead" });
    const [row] = await db.select().from(leads).where(eq(leads.title, "Own lead"));
    expect(text(result)).toContain(row?.id ?? "missing");
  });
});

async function ownerTools(db: Parameters<typeof seedUser>[0], flags: Record<string, boolean>) {
  const [set] = await db
    .insert(permissionSets)
    .values({ name: `ps-${Math.random().toString(36).slice(2)}`, flags })
    .returning();
  const creator = await seedUser(db, { permissionSetId: set?.id });
  const target = await seedUser(db);
  const actor = await hydrateActor(db, creator.id, AbortSignal.timeout(5_000));
  if (actor === null) throw new Error("hydrate failed");
  const server = new McpServer({ name: "write-tools-test", version: "1.0.0" });
  const tools = registerWriteTools(server, () => buildAppContext(db, actor, `mcp:`), db);
  return { tools, creator, target };
}

test("change_deal_owner hands an existing deal to another user", async () => {
  await withTestDb(async (db) => {
    const { tools, creator, target } = await ownerTools(db, {
      "deal.edit_any": true,
      "deal.changeOwner_any": true,
    });
    const seeded = await seedPipelineWithStages(db, ["Open"]);
    const [deal] = await db
      .insert(deals)
      .values({
        title: "Reassigned deal",
        pipelineId: seeded.pipeline.id,
        stageId: seeded.stages[0]!.id,
        ownerId: creator.id,
        visibilityLevel: "all",
      })
      .returning();
    const result = await tools.invoke("change_deal_owner", {
      dealId: deal!.id,
      ownerId: target.id,
      expectedUpdatedAt: deal!.updatedAt.toISOString(),
    });
    expect(result.isError).not.toBe(true);
    const [row] = await db.select().from(deals).where(eq(deals.id, deal!.id));
    expect(row?.ownerId).toBe(target.id);
  });
});

test("change_deal_owner is refused without the change-owner permission", async () => {
  await withTestDb(async (db) => {
    const { tools, creator: rep, target: other } = await ownerTools(db, { "deal.edit_any": true });
    const seeded = await seedPipelineWithStages(db, ["Open"]);
    const [deal] = await db
      .insert(deals)
      .values({
        title: "Kept deal",
        pipelineId: seeded.pipeline.id,
        stageId: seeded.stages[0]!.id,
        ownerId: rep.id,
        visibilityLevel: "all",
      })
      .returning();
    const result = await tools.invoke("change_deal_owner", {
      dealId: deal!.id,
      ownerId: other.id,
      expectedUpdatedAt: deal!.updatedAt.toISOString(),
    });
    expect(text(result)).toContain("E_PERM_001");
    const [row] = await db.select().from(deals).where(eq(deals.id, deal!.id));
    expect(row?.ownerId).toBe(rep.id);
  });
});

async function seedDealOf(db: Parameters<typeof seedUser>[0], ownerId: string) {
  const seeded = await seedPipelineWithStages(db, ["Open"]);
  const [deal] = await db
    .insert(deals)
    .values({
      title: "Private deal",
      pipelineId: seeded.pipeline.id,
      stageId: seeded.stages[0]!.id,
      ownerId,
      visibilityLevel: "owner",
    })
    .returning();
  return { dealId: deal!.id, expectedUpdatedAt: deal!.updatedAt.toISOString() };
}

test("change_deal_owner hides a deal the caller can no longer see", async () => {
  await withTestDb(async (db) => {
    const { tools, creator, target } = await ownerTools(db, {
      "deal.edit_own": true,
      "deal.changeOwner_own": true,
    });
    const deal = await seedDealOf(db, creator.id);
    const result = await tools.invoke("change_deal_owner", { ...deal, ownerId: target.id });
    expect(result.isError).not.toBe(true);
    expect(text(result)).not.toContain("Private deal");
    const [row] = await db.select().from(deals).where(eq(deals.id, deal.dealId));
    expect(row?.ownerId).toBe(target.id);
  });
});

test("convert_deal_to_lead hides the id of a lead the caller cannot see", async () => {
  await withTestDb(async (db) => {
    const { tools, creator, target } = await ownerTools(db, {
      "deal.create": true,
      "deal.edit_own": true,
      "deal.changeOwner_own": true,
    });
    const deal = await seedDealOf(db, creator.id);
    const result = await tools.invoke("convert_deal_to_lead", { ...deal, ownerId: target.id });
    expect(result.isError).not.toBe(true);
    const [lead] = await db.select().from(leads).where(eq(leads.title, "Private deal"));
    expect(lead?.ownerId).toBe(target.id);
    expect(text(result)).not.toContain(lead?.id ?? "missing");
  });
});

test("convert_deal_to_lead refuses another owner without the change-owner permission on that deal", async () => {
  await withTestDb(async (db) => {
    const { tools, creator, target } = await ownerTools(db, {
      "deal.create": true,
      "deal.edit_any": true,
      "deal.changeOwner_own": true,
    });
    const deal = await seedDealOf(db, target.id);
    await db.update(deals).set({ visibilityLevel: "all" }).where(eq(deals.id, deal.dealId));
    const [current] = await db.select().from(deals).where(eq(deals.id, deal.dealId));
    const result = await tools.invoke("convert_deal_to_lead", {
      dealId: deal.dealId,
      expectedUpdatedAt: current?.updatedAt.toISOString(),
      ownerId: creator.id,
    });
    expect(text(result)).toContain("E_PERM_001");
    const [row] = await db.select().from(deals).where(eq(deals.id, deal.dealId));
    expect(row?.archivedAt).toBeNull();
  });
});

test("convert_deal_to_lead refuses a deactivated owner and leaves the deal open", async () => {
  await withTestDb(async (db) => {
    const { tools, creator } = await ownerTools(db, {
      "deal.create": true,
      "deal.edit_own": true,
      "deal.changeOwner_own": true,
    });
    const gone = await seedUser(db, { isActive: false });
    const deal = await seedDealOf(db, creator.id);
    const result = await tools.invoke("convert_deal_to_lead", { ...deal, ownerId: gone.id });
    expect(result.isError).toBe(true);
    const [row] = await db.select().from(deals).where(eq(deals.id, deal.dealId));
    expect(row?.archivedAt).toBeNull();
  });
});

test("convert_deal_to_lead refuses an owner who is being deactivated at the same moment", async () => {
  await withTestDb(async (db) => {
    const { tools, creator, target } = await ownerTools(db, {
      "deal.create": true,
      "deal.edit_own": true,
      "deal.changeOwner_own": true,
    });
    const deal = await seedDealOf(db, creator.id);
    let converting: ReturnType<typeof tools.invoke> | undefined;
    await db.transaction(async (tx) => {
      await tx.update(users).set({ isActive: false }).where(eq(users.id, target.id));
      converting = tools.invoke("convert_deal_to_lead", { ...deal, ownerId: target.id });
      await someoneWaitsForALock((db as typeof db & { $client: Pool }).$client);
    });
    const result = await converting;
    expect(result === undefined ? "" : text(result)).toContain(ERROR_IDS.USER_NOT_FOUND);
    const [row] = await db.select().from(deals).where(eq(deals.id, deal.dealId));
    expect(row?.archivedAt).toBeNull();
  });
});

test("convert_deal_to_lead accepts the current owner's id in capitals without the change-owner permission", async () => {
  await withTestDb(async (db) => {
    const { tools, creator } = await ownerTools(db, { "deal.create": true, "deal.edit_own": true });
    const deal = await seedDealOf(db, creator.id);
    const ownerId = creator.id.toUpperCase();
    const result = await tools.invoke("convert_deal_to_lead", { ...deal, ownerId });
    expect(result.isError).not.toBe(true);
  });
});
