import { expect, it } from "vitest";
import { leads } from "@/db/schema/leads";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { listLeads } from "./leadRepo";

it("lists each lead with its owner's photo", async () => {
  await withTestDb(async (db) => {
    const owner = await seedUser(db, { avatarUrl: "/api/users/u1/avatar?v=1" });
    await db.insert(leads).values({ title: "L", ownerId: owner.id, visibilityLevel: "all" });

    const session = {
      userId: owner.id,
      isAdmin: false,
      isActive: true,
      sessionLive: true,
      visibilityGroupIds: [],
      managedUserIds: [],
    };
    const page = await listLeads(
      db,
      session,
      {
        filter: "inbox",
        offset: 0,
        limit: 10,
        sort: { field: "createdAt", dir: "desc" },
        filters: {},
      },
      new AbortController().signal,
    );

    expect(page.rows[0]?.ownerAvatarUrl).toBe("/api/users/u1/avatar?v=1");
  });
});
