import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { activities, activityTypes, permissionSets } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { buildAppContext } from "@/server/actorContext";
import { hydrateActor } from "@/server/hydrateActor";
import { registerWriteTools } from "./writes";

async function toolsWithFlags(db: Parameters<typeof seedUser>[0], flags: Record<string, boolean>) {
  const [set] = await db
    .insert(permissionSets)
    .values({ name: `ps-${Math.random().toString(36).slice(2)}`, flags })
    .returning();
  const user = await seedUser(db, { permissionSetId: set?.id });
  const actor = await hydrateActor(db, user.id, AbortSignal.timeout(5_000));
  if (actor === null) throw new Error("hydrate failed");
  const server = new McpServer({ name: "activity-permission-test", version: "1.0.0" });
  return registerWriteTools(server, () => buildAppContext(db, actor, `mcp:`), db);
}

async function callTypeId(db: Parameters<typeof seedUser>[0]): Promise<string> {
  const [type] = await db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
  if (type === undefined) throw new Error("call activity type not seeded");
  return type.id;
}

function text(result: { content: Array<{ type: string; text?: string }> }): string {
  return result.content.map((c) => c.text ?? "").join("");
}

test("create_activity is denied without activity.create and inserts no row", async () => {
  await withTestDb(async (db) => {
    const tools = await toolsWithFlags(db, { "activity.create": false });
    const typeId = await callTypeId(db);
    const result = await tools.invoke("create_activity", {
      typeId,
      subject: "Denied Activity",
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain(ERROR_IDS.PERM_DENIED);
    const rows = await db
      .select()
      .from(activities)
      .where(eq(activities.subject, "Denied Activity"));
    expect(rows).toHaveLength(0);
  });
});

test("create_activity succeeds with activity.create", async () => {
  await withTestDb(async (db) => {
    const tools = await toolsWithFlags(db, { "activity.create": true });
    const typeId = await callTypeId(db);
    const result = await tools.invoke("create_activity", {
      typeId,
      subject: "Allowed Activity",
    });
    expect(result.isError).not.toBe(true);
    const rows = await db
      .select()
      .from(activities)
      .where(eq(activities.subject, "Allowed Activity"));
    expect(rows).toHaveLength(1);
  });
});
