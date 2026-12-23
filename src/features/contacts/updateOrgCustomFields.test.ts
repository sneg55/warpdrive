import { expect, it } from "vitest";
import { customFieldDefs, organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { updateOrg } from "./orgsRepo";
import type { ContactActor } from "./personsRepo";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

async function setup(db: Db): Promise<{ actor: ContactActor; id: string }> {
  const owner = await seedUser(db, { isAdmin: true });
  await db.insert(customFieldDefs).values([
    { targetEntity: "organization", type: "text", name: "VAT", key: "vat" },
    { targetEntity: "organization", type: "text", name: "Tier", key: "tier" },
  ]);
  const [org] = await db
    .insert(organizations)
    .values({
      name: "Acme",
      ownerId: owner.id,
      visibilityLevel: "all",
      customFields: { vat: "DE1", tier: "gold" },
    })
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

it("without a mode, the custom fields sent replace the stored ones", async () => {
  await withTestDb(async (db) => {
    const { actor, id } = await setup(db);
    const result = await updateOrg(db, actor, { id, customFields: { vat: "DE2" } }, SIG());
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.value.customFields).toStrictEqual({ vat: "DE2" });
  });
});

it("in merge mode, the custom fields not sent keep their values", async () => {
  await withTestDb(async (db) => {
    const { actor, id } = await setup(db);
    const result = await updateOrg(db, actor, { id, customFields: { vat: "DE2" } }, SIG(), {
      customFields: "merge",
    });
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.value.customFields).toStrictEqual({ vat: "DE2", tier: "gold" });
  });
});
