import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { customFieldDefs, organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { updateOrg } from "./orgsRepo";
import type { ContactActor } from "./personsRepo";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const ROUNDS = 10;
const MORE_THAN_POOL_SIZE = 8;
const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

async function seedOwnedOrg(db: Db): Promise<{ actor: ContactActor; id: string }> {
  const owner = await seedUser(db, { isAdmin: true });
  const [org] = await db
    .insert(organizations)
    .values({ name: "Acme", ownerId: owner.id, visibilityLevel: "all" })
    .returning();
  if (org === undefined) expect.unreachable("seed organization missing");
  return {
    id: org.id,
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

it("parallel updates of different fields both persist", async () => {
  await withTestDb(async (db) => {
    const { actor, id } = await seedOwnedOrg(db);
    for (let round = 0; round < ROUNDS; round += 1) {
      const domain = `d${round}.example`;
      const industry = `industry ${round}`;
      const results = await Promise.all([
        updateOrg(db, actor, { id, domain }, SIG()),
        updateOrg(db, actor, { id, industry }, SIG()),
      ]);
      expect(results.every((result) => result.ok)).toBe(true);
      const [stored] = await db.select().from(organizations).where(eq(organizations.id, id));
      expect(stored).toMatchObject({ domain, industry });
    }
  });
});

it("more parallel custom field updates than pool connections all finish", async () => {
  await withTestDb(async (db) => {
    const { actor, id } = await seedOwnedOrg(db);
    await db
      .insert(customFieldDefs)
      .values({ targetEntity: "organization", type: "text", name: "VAT", key: "vat" });
    const results = await Promise.all(
      Array.from({ length: MORE_THAN_POOL_SIZE }, (_, index) =>
        updateOrg(db, actor, { id, customFields: { vat: `DE${index}` } }, SIG()),
      ),
    );
    expect(results.every((result) => result.ok)).toBe(true);
  });
}, 20_000);
