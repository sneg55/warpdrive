import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { organizations } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { mergeOrgs } from "./merge";
import { adminActor } from "./mergeTestActors";

it("merges two organizations as the dialogs send it, with no field chosen", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db);
    const org = { ownerId: user.id, visibilityLevel: "all" as const };
    const [survivor, merged] = await db
      .insert(organizations)
      .values([
        { ...org, name: "Acme" },
        { ...org, name: "Acme Inc" },
      ])
      .returning();
    if (survivor === undefined || merged === undefined) throw new Error("seed failed");

    const args = { survivorId: survivor.id, mergedId: merged.id, fieldChoices: {} };
    const result = await mergeOrgs(db, adminActor(user.id), args, new AbortController().signal);

    expect(result).toMatchObject({ ok: true, value: { id: survivor.id, name: "Acme" } });
    const [gone] = await db.select().from(organizations).where(eq(organizations.id, merged.id));
    expect(gone?.deletedAt).toBeInstanceOf(Date);
  });
});
