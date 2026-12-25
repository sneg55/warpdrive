import { describe, expect, it } from "vitest";
import { userPreferences } from "@/db/schema";
import { leads } from "@/db/schema/leads";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { zonedDayStart, zonedYmd } from "@/lib/zonedDay";
import { createCaller } from "@/server/trpc/root";

const PROFILE_ZONE = "Asia/Tokyo";

describe("lead.list time zone", () => {
  it("buckets next activities by the day in the caller's saved profile zone", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      await db.insert(userPreferences).values({ userId: user.id, timezone: PROFILE_ZONE });
      const today = zonedYmd(new Date(), PROFILE_ZONE);
      const firstInstant = zonedDayStart(today, 0, PROFILE_ZONE);
      const lastInstant = new Date(zonedDayStart(today, 1, PROFILE_ZONE).getTime() - 1000);
      await db.insert(leads).values(
        [firstInstant, lastInstant].map((nextActivityAt, i) => ({
          title: i === 0 ? "start of the day" : "end of the day",
          ownerId: user.id,
          visibilityLevel: "all" as const,
          nextActivityAt,
        })),
      );
      const caller = createCaller({
        db,
        session: { userId: user.id, sessionId: "s" },
        actor: {
          id: user.id,
          type: "regular",
          isActive: true,
          name: "Owner",
          email: "owner@example.com",
          avatarUrl: null,
          flags: new Set(),
          groupIds: new Set<string>(),
        },
      });

      const out = await caller.lead.list({ filters: { nextActivity: "today" }, timeZone: "UTC" });

      expect(out.rows.map((r) => r.title).sort()).toEqual(["end of the day", "start of the day"]);
    });
  });
});
