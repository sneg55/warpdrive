import { describe, expect, it } from "vitest";
import { organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { findOrgsByName } from "./findOrgsByName";
import type { ContactActor } from "./personsRepo";

function regularActor(id: string): ContactActor {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
    primaryVisibilityGroupId: null,
  };
}

async function seedOrg(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  ownerId: string,
  name: string,
  visibilityLevel: "all" | "owner" = "all",
): Promise<string> {
  const [row] = await db
    .insert(organizations)
    .values({ name, ownerId, visibilityLevel, customFields: {} })
    .returning();
  if (row === undefined) throw new Error("seedOrg: insert returned no rows");
  return row.id;
}

describe("findOrgsByName", () => {
  it("orders exact matches first, then prefixes, then other substrings, alphabetical within tier", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      await seedOrg(db, me.id, "Mangrove Acme Co");
      await seedOrg(db, me.id, "Acme Logistics");
      await seedOrg(db, me.id, "ACME Corp");
      await seedOrg(db, me.id, "Acme GmbH");

      const rows = await findOrgsByName(
        db,
        regularActor(me.id),
        "acme",
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(rows.map((row) => row.name)).toStrictEqual([
        "ACME Corp",
        "Acme GmbH",
        "Acme Logistics",
        "Mangrove Acme Co",
      ]);
    });
  });

  it("matches case-insensitively on the trimmed query", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      await seedOrg(db, me.id, "ACME GmbH");
      await seedOrg(db, me.id, "Zeta");

      const rows = await findOrgsByName(
        db,
        regularActor(me.id),
        "  aCmE  ",
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(rows.map((row) => row.name)).toStrictEqual(["ACME GmbH"]);
    });
  });

  it("treats percent and underscore as literal text", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      await seedOrg(db, me.id, "50% Off Co");
      await seedOrg(db, me.id, "a_b Cnc");
      await seedOrg(db, me.id, "Plain Shop");

      const percent = await findOrgsByName(
        db,
        regularActor(me.id),
        "50%",
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(percent.map((row) => row.name)).toStrictEqual(["50% Off Co"]);

      const literalPercent = await findOrgsByName(
        db,
        regularActor(me.id),
        "%",
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(literalPercent.map((row) => row.name)).toStrictEqual(["50% Off Co"]);

      const underscore = await findOrgsByName(
        db,
        regularActor(me.id),
        "a_b",
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(underscore.map((row) => row.name)).toStrictEqual(["a_b Cnc"]);
    });
  });

  it("returns only organizations visible to the actor", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      const other = await seedUser(db);
      await seedOrg(db, me.id, "Acme Public");
      await seedOrg(db, other.id, "Acme Private", "owner");

      const rows = await findOrgsByName(
        db,
        regularActor(me.id),
        "acme",
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(rows.map((row) => row.name)).toStrictEqual(["Acme Public"]);
    });
  });

  it("paginates after the ordering, so page one starts with the exact matches", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      await seedOrg(db, me.id, "Mangrove Acme Co");
      await seedOrg(db, me.id, "Acme Logistics");
      await seedOrg(db, me.id, "Acme GmbH");

      const page = await findOrgsByName(
        db,
        regularActor(me.id),
        "acme",
        { start: 1, limit: 2 },
        AbortSignal.timeout(10_000),
      );
      expect(page.map((row) => row.name)).toStrictEqual(["Acme Logistics", "Mangrove Acme Co"]);
    });
  });

  it("answers an empty array when nothing matches", async () => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      await seedOrg(db, me.id, "Unrelated");

      const rows = await findOrgsByName(
        db,
        regularActor(me.id),
        "acme",
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(rows).toStrictEqual([]);
    });
  });

  it.each([
    "İstanbul AS",
    "ΟΔΟΣ",
    "Ärzte GmbH",
  ])("finds %s by its own name, ahead of a longer name", async (name) => {
    await withTestDb(async (db) => {
      const me = await seedUser(db);
      await seedOrg(db, me.id, `${name} Holding`);
      await seedOrg(db, me.id, name);

      const rows = await findOrgsByName(
        db,
        regularActor(me.id),
        name,
        { start: 0, limit: 100 },
        AbortSignal.timeout(10_000),
      );
      expect(rows.map((row) => row.name)).toStrictEqual([name, `${name} Holding`]);
    });
  });
});
