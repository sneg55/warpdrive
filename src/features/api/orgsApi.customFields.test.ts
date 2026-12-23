import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { customFieldDefs, organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { apiSend, errorId, SIG, seedCaller } from "./dealsApi.test-helpers";
import { patchOrganization } from "./orgsApi";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const STORED = { vat: "DE1", tier: "gold", seats: 5, retired: "kept" };
const ROUNDS = 10;

async function setup(db: Db) {
  const { userId, token } = await seedCaller(db);
  await db.insert(customFieldDefs).values([
    { targetEntity: "organization", type: "text", name: "VAT", key: "vat" },
    { targetEntity: "organization", type: "text", name: "Tier", key: "tier" },
    { targetEntity: "organization", type: "numeric", name: "Seats", key: "seats" },
    {
      targetEntity: "organization",
      type: "text",
      name: "Retired",
      key: "retired",
      archivedAt: new Date(),
    },
  ]);
  const [org] = await db
    .insert(organizations)
    .values({ name: "Acme", ownerId: userId, visibilityLevel: "all", customFields: STORED })
    .returning();
  if (org === undefined) expect.unreachable("seed organization missing");
  return {
    patch: (body: object) => patchOrganization(db, apiSend(token, "PATCH", body), SIG(), org.id),
    stored: async () => {
      const [row] = await db.select().from(organizations).where(eq(organizations.id, org.id));
      return row;
    },
  };
}

describe("PATCH /api/v1/organizations/{id} customFields", () => {
  test("changes only the keys sent and keeps the rest, archived fields included", async () => {
    await withTestDb(async (db) => {
      const { patch, stored } = await setup(db);
      const res = await patch({ customFields: { vat: "DE2" } });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ customFields: { ...STORED, vat: "DE2" } });
      expect((await stored())?.customFields).toStrictEqual({ ...STORED, vat: "DE2" });
    });
  });

  test("an empty object changes no custom field", async () => {
    await withTestDb(async (db) => {
      const { patch, stored } = await setup(db);
      expect((await patch({ customFields: {} })).status).toBe(200);
      expect((await stored())?.customFields).toStrictEqual(STORED);
    });
  });

  test("an empty string empties a text field", async () => {
    await withTestDb(async (db) => {
      const { patch, stored } = await setup(db);
      expect((await patch({ customFields: { tier: "" } })).status).toBe(200);
      expect((await stored())?.customFields).toStrictEqual({ ...STORED, tier: "" });
    });
  });

  test.each([
    ["an unknown key", { vta: "DE2" }],
    ["an archived key", { retired: "changed" }],
    ["a value of the wrong type", { seats: "many" }],
    ["null", { seats: null }],
  ])("%s answers 400 E_CF_003 and writes nothing", async (_case, customFields) => {
    await withTestDb(async (db) => {
      const { patch, stored } = await setup(db);
      const res = await patch({ name: "Renamed", customFields: { vat: "DE2", ...customFields } });
      expect(res.status).toBe(400);
      expect(await errorId(res)).toBe("E_CF_003");
      expect(await stored()).toMatchObject({ name: "Acme", customFields: STORED });
    });
  });

  test("parallel requests for different keys both persist", async () => {
    await withTestDb(async (db) => {
      const { patch, stored } = await setup(db);
      for (let round = 0; round < ROUNDS; round += 1) {
        const vat = `DE${round}`;
        const tier = `tier ${round}`;
        const responses = await Promise.all([
          patch({ customFields: { vat } }),
          patch({ customFields: { tier } }),
        ]);
        expect(responses.map((res) => res.status)).toStrictEqual([200, 200]);
        expect((await stored())?.customFields).toStrictEqual({ ...STORED, vat, tier });
      }
    });
  });
});
