import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { customFieldDefs, persons } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { type ContactActor, updatePerson } from "./personsRepo";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const ROUNDS = 10;
const MORE_THAN_POOL_SIZE = 8;
const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

async function seedOwnedPerson(db: Db): Promise<{ actor: ContactActor; id: string }> {
  const owner = await seedUser(db, { isAdmin: true });
  await db.insert(customFieldDefs).values([
    { targetEntity: "person", type: "text", name: "Region", key: "region" },
    { targetEntity: "person", type: "text", name: "Tier", key: "tier" },
  ]);
  const [person] = await db
    .insert(persons)
    .values({ name: "Jane", ownerId: owner.id, visibilityLevel: "all" })
    .returning();
  if (person === undefined) expect.unreachable("seed person missing");
  return {
    id: person.id,
    actor: {
      id: owner.id,
      type: "admin",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(),
      primaryVisibilityGroupId: null,
    },
  };
}

it("parallel merges of different custom fields both persist", async () => {
  await withTestDb(async (db) => {
    const { actor, id } = await seedOwnedPerson(db);
    const merge = (customFields: Record<string, string>) =>
      updatePerson(db, actor, { id, customFields }, SIG(), "requires-contact-edit", {
        customFields: "merge",
      });
    for (let round = 0; round < ROUNDS; round += 1) {
      const region = `region ${round}`;
      const tier = `tier ${round}`;
      const results = await Promise.all([merge({ region }), merge({ tier })]);
      expect(results.every((result) => result.ok)).toBe(true);
      const [stored] = await db.select().from(persons).where(eq(persons.id, id));
      expect(stored?.customFields).toEqual({ region, tier });
    }
  });
});

it("more parallel custom field updates than pool connections all finish", async () => {
  await withTestDb(async (db) => {
    const { actor, id } = await seedOwnedPerson(db);
    const results = await Promise.all(
      Array.from({ length: MORE_THAN_POOL_SIZE }, (_, index) =>
        updatePerson(db, actor, { id, customFields: { tier: `T${index}` } }, SIG()),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
  });
}, 20_000);
