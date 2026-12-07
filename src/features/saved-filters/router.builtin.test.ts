// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import { settings } from "@/db/schema/system";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { setPreferences } from "@/features/identity/preferencesRepo";
import type { HydratedActor } from "@/server/hydrateActor";
import { createCaller } from "@/server/trpc/root";
import { builtinFiltersFor } from "./builtin";
import { filterSessionNoFlag } from "./filterAst.test-helpers";
import { saveFilter } from "./savedFilterActions";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

function makeCaller(db: Db, userId: string): ReturnType<typeof createCaller> {
  const actor: HydratedActor = {
    id: userId,
    type: "regular",
    isActive: true,
    name: "Test User",
    email: "test@example.com",
    avatarUrl: null,
    flags: new Set<PermissionFlagKey>(),
    groupIds: new Set<string>(),
  };
  return createCaller({ db, session: { userId, sessionId: "test-session" }, actor });
}

async function seedSettings(db: Db): Promise<void> {
  await db.insert(settings).values({
    id: true,
    baseCurrency: "USD",
    defaultVisibilityLevels: { deal: "all", person: "all", organization: "all" },
  });
}

describe("built-in filters in the list endpoints", () => {
  it("returns the entity's built-ins before the user's own, marked builtin and not own", async () => {
    await withTestDb(async (db) => {
      await seedSettings(db);
      const u = await seedUser(db);
      await saveFilter(
        db,
        filterSessionNoFlag(u.id),
        {
          name: "Acme people",
          targetEntity: "person",
          definition: { conditions: [{ field: "name", op: "contains", value: "acme" }] },
          isShared: false,
        },
        new AbortController().signal,
      );
      const rows = await makeCaller(db, u.id).savedFilters.listByTarget({ targetEntity: "person" });
      const expected = builtinFiltersFor("person").map((f) => f.id);
      expect(rows.map((r) => r.id)).toEqual([...expected, rows[expected.length]?.id]);
      for (const r of rows.slice(0, expected.length)) {
        expect(r).toMatchObject({
          builtin: true,
          isOwn: false,
          isShared: false,
          favorite: false,
          targetEntity: "person",
        });
        expect(r).not.toHaveProperty("ownerId");
      }
      expect(rows[expected.length]).toMatchObject({ name: "Acme people", builtin: false });
    });
  });

  it("reflects the user's starred built-ins and nobody else's", async () => {
    await withTestDb(async (db) => {
      await seedSettings(db);
      const u = await seedUser(db);
      const other = await seedUser(db);
      await setPreferences(
        db,
        u.id,
        { ui: { favoriteBuiltinFilters: ["builtin:lead:my-leads"] } },
        new AbortController().signal,
      );
      const mine = await makeCaller(db, u.id).savedFilters.listByTarget({ targetEntity: "lead" });
      expect(mine.map((r) => [r.id, r.favorite])).toEqual([["builtin:lead:my-leads", true]]);
      const theirs = await makeCaller(db, other.id).savedFilters.listByTarget({
        targetEntity: "lead",
      });
      expect(theirs.map((r) => r.favorite)).toEqual([false]);
    });
  });

  it("deal.savedFilters leads with the deal built-ins, parsed, including rotting", async () => {
    await withTestDb(async (db) => {
      await seedSettings(db);
      const u = await seedUser(db);
      const rows = await makeCaller(db, u.id).deal.savedFilters();
      expect(rows.map((r) => r.id)).toEqual(builtinFiltersFor("deal").map((f) => f.id));
      const rotting = rows.find((r) => r.id === "builtin:deal:my-rotting");
      expect(rotting?.definition).toEqual({
        combinator: "and",
        conditions: [{ field: "ownerId", op: "eq", value: "me" }],
        rotting: true,
      });
    });
  });
});
