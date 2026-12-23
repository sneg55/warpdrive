import { expect, it } from "vitest";
import { leads } from "@/db/schema/leads";
import { persons } from "@/db/schema/persons";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { leadsForPerson } from "./leadsForPerson";

function session(userId: string) {
  return {
    userId,
    isAdmin: false,
    isActive: true,
    sessionLive: true,
    visibilityGroupIds: [],
    managedUserIds: [],
  };
}

it("lists a person's visible leads newest first, without deleted or unrelated ones", async () => {
  await withTestDb(async (db) => {
    const owner = await seedUser(db);
    const other = await seedUser(db);
    const [jane, joe] = await db
      .insert(persons)
      .values([
        { name: "Jane Roe", ownerId: owner.id, visibilityLevel: "all" },
        { name: "Joe Doe", ownerId: owner.id, visibilityLevel: "all" },
      ])
      .returning();
    if (jane === undefined || joe === undefined) throw new Error("setup failed");
    const base = { ownerId: owner.id, visibilityLevel: "all" as const, personId: jane.id };
    const archivedAt = new Date("2026-02-02T00:00:00Z");
    await db.insert(leads).values([
      { ...base, title: "Older", archivedAt, createdAt: new Date("2026-01-01T00:00:00Z") },
      { ...base, title: "Newer", createdAt: new Date("2026-02-01T00:00:00Z") },
      {
        ...base,
        title: "Private",
        visibilityLevel: "owner",
        createdAt: new Date("2026-03-01T00:00:00Z"),
      },
      { ...base, title: "Deleted", deletedAt: new Date() },
      { ...base, title: "Someone else's", personId: joe.id },
    ]);

    const signal = new AbortController().signal;
    const forOwner = await leadsForPerson(db, session(owner.id), jane.id, signal);
    const forOther = await leadsForPerson(db, session(other.id), jane.id, signal);

    expect(forOwner.map((l) => l.title)).toEqual(["Private", "Newer", "Older"]);
    expect(forOther.map((l) => l.title)).toEqual(["Newer", "Older"]);
    expect(forOther[1]?.archivedAt).toEqual(archivedAt);
  });
});
