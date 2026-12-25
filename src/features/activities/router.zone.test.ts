import { describe, expect, it } from "vitest";
import { userPreferences } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createCaller } from "@/server/trpc/root";
import { actor, callTypeId, minimalActivityInput, sig } from "./activityRowsTestHelpers";
import { createActivity } from "./repo";

describe("activities.listRows time zone", () => {
  it("filters due days in the caller's saved profile zone", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      await db.insert(userPreferences).values({ userId: user.id, timezone: "Asia/Tokyo" });
      const typeId = await callTypeId(db);
      await createActivity(
        db,
        actor(user.id),
        minimalActivityInput(typeId, "Morning in Tokyo", { dueAt: "2026-07-09T20:00:00.000Z" }),
        sig(),
      );
      const caller = createCaller({
        db,
        session: { userId: user.id, sessionId: "s" },
        actor: { ...actor(user.id), name: "Owner", email: "owner@example.com", avatarUrl: null },
      });

      const rows = await caller.activities.listRows({
        from: "2026-07-10",
        to: "2026-07-10",
        timeZone: "UTC",
      });

      expect(rows.map((r) => r.subject)).toEqual(["Morning in Tokyo"]);
    });
  });
});
