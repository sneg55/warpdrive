import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { apiGet, apiSend, errorId, SIG, seedCaller } from "./dealsApi.test-helpers";
import { buildOpenApiDocument } from "./openapi";
import { getOrganizations, patchOrganization, postOrganizations } from "./orgsApi";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const ORGS_URL = "http://localhost/api/v1/organizations";
const BEFORE = new Date("2026-01-01T00:00:00.000Z");

async function setup(db: Db) {
  const { userId, token } = await seedCaller(db);
  const [org] = await db
    .insert(organizations)
    .values({ name: "Acme", ownerId: userId, visibilityLevel: "all", updatedAt: BEFORE })
    .returning();
  if (org === undefined) expect.unreachable("seed organization missing");
  return {
    id: org.id,
    post: (body: object) => postOrganizations(db, apiSend(token, "POST", body), SIG()),
    patch: (body: object) => patchOrganization(db, apiSend(token, "PATCH", body), SIG(), org.id),
    lookup: (query: string) => getOrganizations(db, apiGet(token, `${ORGS_URL}?${query}`), SIG()),
  };
}

function documentedFields(): string[] {
  const schema = buildOpenApiDocument().components?.schemas?.Organization ?? {};
  return "properties" in schema ? Object.keys(schema.properties ?? {}).sort() : [];
}

describe("organizations API contract", () => {
  test("create, lookup and update return exactly the documented fields", async () => {
    await withTestDb(async (db) => {
      const { post, patch, lookup } = await setup(db);
      const [found] = (await (await lookup("name=acme")).json()) as object[];
      const records = [
        await (await post({ name: "Beta" })).json(),
        await (await patch({ industry: "Retail" })).json(),
        found,
      ] as object[];
      expect(documentedFields()).toContain("id");
      for (const record of records) {
        expect(Object.keys(record).sort()).toStrictEqual(documentedFields());
      }
    });
  });

  test("a create body with an unknown or update-only field answers 400 and creates nothing", async () => {
    await withTestDb(async (db) => {
      const { post } = await setup(db);
      for (const extra of [{ domain: "beta.example" }, { ownerId: "x" }, { nmae: "Beta" }]) {
        const res = await post({ name: "Beta", ...extra });
        expect(res.status).toBe(400);
        expect(await errorId(res)).toBe("E_CONTACT_010");
      }
      expect(await db.select().from(organizations)).toHaveLength(1);
    });
  });

  test("an update body with an unknown field answers 400 and writes nothing", async () => {
    await withTestDb(async (db) => {
      const { id, patch } = await setup(db);
      for (const extra of [{ nmae: "Beta" }, { id }, { expectedUpdatedAt: BEFORE }]) {
        const res = await patch({ industry: "Retail", ...extra });
        expect(res.status).toBe(400);
        expect(await errorId(res)).toBe("E_CONTACT_008");
      }
      const [stored] = await db.select().from(organizations).where(eq(organizations.id, id));
      expect(stored).toMatchObject({ industry: null, updatedAt: BEFORE });
    });
  });

  test.each([
    "name=zeta&name=acme",
    "name=acme&start=0&start=1",
    "name=acme&start=",
    "name=acme&limit=",
    "name=%20%20",
  ])("the lookup query %s answers 400 E_API_005", async (query) => {
    await withTestDb(async (db) => {
      const { lookup } = await setup(db);
      const res = await lookup(query);
      expect(res.status).toBe(400);
      expect(await errorId(res)).toBe("E_API_005");
    });
  });

  test("an update that changes nothing still moves updatedAt", async () => {
    await withTestDb(async (db) => {
      const { patch } = await setup(db);
      const res = await patch({});
      expect(res.status).toBe(200);
      const { updatedAt } = (await res.json()) as { updatedAt: string };
      expect(new Date(updatedAt).getTime()).toBeGreaterThan(BEFORE.getTime());
    });
  });

  test("a deleted organization answers 404 on update and is absent from the lookup", async () => {
    await withTestDb(async (db) => {
      const { id, patch, lookup } = await setup(db);
      await db.update(organizations).set({ deletedAt: new Date() }).where(eq(organizations.id, id));
      const res = await patch({ name: "Beta" });
      expect(res.status).toBe(404);
      expect(await errorId(res)).toBe("E_CONTACT_001");
      expect(await (await lookup("name=acme")).json()).toStrictEqual([]);
    });
  });
});
