import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { Db } from "@/db/client";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { seedDeal, seedPerson } from "@/features/intercom/seed.test-helpers";
import { at, seedXAccount, seedXConversation, seedXMessage } from "./reads.test-helpers";
import { makeXDmsRouter } from "./router";

function callerFor(db: Db, userId: string, enabled: boolean) {
  return makeXDmsRouter(() => enabled).createCaller({
    db,
    session: { userId, sessionId: "test-session" },
    actor: {
      id: userId,
      type: "regular",
      isActive: true,
      flags: new Set(),
      groupIds: new Set<string>(),
      name: "Test User",
      email: "test@example.com",
      avatarUrl: null,
    },
  });
}

async function seedDealWorld(db: Db) {
  const owner = await seedUser(db);
  const person = await seedPerson(db, { ownerId: owner.id });
  await db.execute(
    sql`UPDATE persons SET custom_fields = '{"X URL":"https://x.com/maker"}'::jsonb WHERE id = ${person}`,
  );
  const dealId = await seedDeal(db, { ownerId: owner.id, personId: person });
  const accountId = await seedXAccount(db, { members: [] });
  const conversationId = await seedXConversation(db, accountId, { username: "maker" });
  await seedXMessage(db, conversationId, { direction: "inbound", at: at("2026-11-01T10:00:00Z") });
  return { owner, dealId, conversationId };
}

async function codeOf(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return e instanceof TRPCError ? `${e.code}:${e.message}` : "other";
  }
}

describe("x dms router on deals", () => {
  it("returns nothing for a deal when the feature is off", async () => {
    await withTestDb(async (db) => {
      const w = await seedDealWorld(db);
      const caller = callerFor(db, w.owner.id, false);
      expect(await caller.dealConversations({ dealId: w.dealId })).toEqual([]);
      expect(
        await codeOf(caller.dealMessages({ dealId: w.dealId, conversationId: w.conversationId })),
      ).toBe("NOT_FOUND:E_X_007");
    });
  });

  it("lists and opens the deal's matched conversation when the feature is on", async () => {
    await withTestDb(async (db) => {
      const w = await seedDealWorld(db);
      const caller = callerFor(db, w.owner.id, true);
      const rows = await caller.dealConversations({ dealId: w.dealId });
      expect(rows.map((r) => r.id)).toEqual([w.conversationId]);
      const detail = await caller.dealMessages({
        dealId: w.dealId,
        conversationId: w.conversationId,
      });
      expect(detail.messages).toHaveLength(1);
    });
  });
});
