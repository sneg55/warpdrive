import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { eq } from "drizzle-orm";
import { expect, test } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { organizations, permissionSets, persons } from "@/db/schema";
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
  const server = new McpServer({ name: "contact-permission-test", version: "1.0.0" });
  return registerWriteTools(server, () => buildAppContext(db, actor, `mcp:`), db);
}

function text(result: { content: Array<{ type: string; text?: string }> }): string {
  return result.content.map((c) => c.text ?? "").join("");
}

test("create_person is denied without contact.create and inserts no row", async () => {
  await withTestDb(async (db) => {
    const tools = await toolsWithFlags(db, { "contact.create": false });
    const result = await tools.invoke("create_person", { name: "Denied Person" });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain(ERROR_IDS.PERM_DENIED);
    const rows = await db.select().from(persons).where(eq(persons.name, "Denied Person"));
    expect(rows).toHaveLength(0);
  });
});

test("create_organization is denied without contact.create and inserts no row", async () => {
  await withTestDb(async (db) => {
    const tools = await toolsWithFlags(db, { "contact.create": false });
    const result = await tools.invoke("create_organization", { name: "Denied Org" });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain(ERROR_IDS.PERM_DENIED);
    const rows = await db.select().from(organizations).where(eq(organizations.name, "Denied Org"));
    expect(rows).toHaveLength(0);
  });
});

test("create_person and create_organization succeed with contact.create", async () => {
  await withTestDb(async (db) => {
    const tools = await toolsWithFlags(db, { "contact.create": true });
    const person = await tools.invoke("create_person", { name: "Allowed Person" });
    const org = await tools.invoke("create_organization", { name: "Allowed Org" });
    expect(person.isError).not.toBe(true);
    expect(org.isError).not.toBe(true);
  });
});
