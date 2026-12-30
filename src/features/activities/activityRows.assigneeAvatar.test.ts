import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { activities, activityTypes } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { listActivityRows } from "./activityRows";

it("lists each activity with its assignee's photo", async () => {
  await withTestDb(async (db) => {
    const user = await seedUser(db, { avatarUrl: "/api/users/u1/avatar?v=1" });
    const actor: PermSetUser = {
      id: user.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      flags: new Set(),
    };
    const [type] = await db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
    if (type === undefined) throw new Error("activity type 'call' not found");
    await db
      .insert(activities)
      .values({ typeId: type.id, subject: "Call", ownerId: user.id, assigneeId: user.id });

    const rows = await listActivityRows(
      db,
      actor,
      {
        ownerId: null,
        done: "all",
        from: null,
        to: null,
        dateBasis: "due",
        pipelineId: null,
        typeKey: null,
      },
      new AbortController().signal,
    );

    expect(rows[0]?.assigneeAvatarUrl).toBe("/api/users/u1/avatar?v=1");
  });
});
