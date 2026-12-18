import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { deals, lostReasons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { buildMcpServer } from "@/features/mcp/server";
import { updateSettings } from "@/features/settings/settingsRepo";
import { buildAppContext } from "@/server/actorContext";
import { hydrateActor } from "@/server/hydrateActor";
import { registerReadTools } from "./reads";
import { registerWriteTools } from "./writes";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];
const sig = () => AbortSignal.timeout(5_000);

async function setup(db: Db) {
  const user = await seedUser(db, { isAdmin: true });
  const seeded = await seedPipelineWithStages(db, ["Open"]);
  const [deal] = await db
    .insert(deals)
    .values({
      title: "MCP lost deal",
      pipelineId: seeded.pipeline.id,
      stageId: seeded.stages[0]!.id,
      ownerId: user.id,
      visibilityLevel: "all",
    })
    .returning();
  if (deal === undefined) throw new Error("deal insert returned undefined");
  const actor = await hydrateActor(db, user.id, sig());
  if (actor === null) throw new Error("actor did not hydrate");
  const getCtx = () => buildAppContext(db, actor, `mcp:`);
  const server = new McpServer({ name: "lost-reason-test", version: "1.0.0" });
  const writes = registerWriteTools(server, getCtx, db);
  const reads = registerReadTools(server, getCtx);
  return { deal, writes, reads, getCtx };
}

function text(result: CallToolResult): string {
  const first = result.content[0];
  return first?.type === "text" ? first.text : "";
}

describe("MCP update_deal lost reasons", () => {
  it("advertises lostReasonId and lostReasonName and points agents at get_deal", async () => {
    await withTestDb(async (db) => {
      const { getCtx } = await setup(db);
      const server = buildMcpServer(getCtx, db);
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await server.connect(serverTransport);
      const client = new Client({ name: "test", version: "0.0.0" });
      await client.connect(clientTransport);
      try {
        const listed = await client.listTools();
        const tool = listed.tools.find((t) => t.name === "update_deal");
        expect(tool?.description).toMatch(/lostReasonOptions/);
        expect(tool?.description).toMatch(/get_deal/);
        expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(
          expect.arrayContaining(["lostReasonId", "lostReasonName", "lostReason"]),
        );
      } finally {
        await client.close();
        await server.close();
      }
    });
  });

  it("marks a deal lost by exact reason name and keeps lostReason as the comment", async () => {
    await withTestDb(async (db) => {
      const { deal, writes } = await setup(db);
      await updateSettings(db, { requireLostReason: true }, sig());
      const [reason] = await db.insert(lostReasons).values({ name: "Picked a rival" }).returning();
      const result = await writes.invoke("update_deal", {
        dealId: deal.id,
        expectedUpdatedAt: deal.updatedAt.toISOString(),
        status: "lost",
        lostReasonName: "Picked a rival",
        lostReason: "went with the incumbent",
      });
      expect(result.isError).not.toBe(true);
      const [row] = await db.select().from(deals).where(eq(deals.id, deal.id));
      expect(row?.status).toBe("lost");
      expect(row?.lostReasonId).toBe(reason?.id);
      expect(row?.lostReason).toBe("went with the incumbent");
    });
  });

  it("rejects status lost without a preset reason and lists the active names", async () => {
    await withTestDb(async (db) => {
      const { deal, writes } = await setup(db);
      await updateSettings(db, { requireLostReason: true }, sig());
      await db.insert(lostReasons).values({ name: "Picked a rival" });
      const result = await writes.invoke("update_deal", {
        dealId: deal.id,
        expectedUpdatedAt: deal.updatedAt.toISOString(),
        status: "lost",
        lostReason: "free text only",
      });
      expect(result.isError).toBe(true);
      expect(text(result)).toContain(ERROR_IDS.DEAL_LOST_REASON_MISSING);
      expect(text(result)).toContain("Picked a rival");
    });
  });

  it("get_deal lists active lost reasons by their order column", async () => {
    await withTestDb(async (db) => {
      const { deal, reads } = await setup(db);
      await db.insert(lostReasons).values({ name: "Inserted first, ordered last", order: 1000 });
      await db.insert(lostReasons).values({ name: "Inserted second, ordered first", order: -1000 });
      const result = await reads.invoke("get_deal", { id: deal.id });
      const body = JSON.parse(text(result)) as { lostReasonOptions: Array<{ name: string }> };
      const names = body.lostReasonOptions.map((o) => o.name);
      expect(names[0]).toBe("Inserted second, ordered first");
      expect(names.at(-1)).toBe("Inserted first, ordered last");
    });
  });
});
