import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { actorOf, seedDeal, seedPerson } from "@/features/intercom/seed.test-helpers";
import { getDealXMessages, listDealXConversations } from "./dealReads";
import { at, seedXAccount, seedXConversation, seedXMessage, sig } from "./reads.test-helpers";

type Db = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function setXUrl(db: Db, personId: string, fields: Record<string, string>): Promise<void> {
  await db.execute(
    sql`UPDATE persons SET custom_fields = ${JSON.stringify(fields)}::jsonb WHERE id = ${personId}`,
  );
}

async function seedMatchedDeal(db: Db) {
  const owner = await seedUser(db);
  const member = await seedUser(db);
  const person = await seedPerson(db, { ownerId: owner.id });
  await setXUrl(db, person, { "X URL": "https://x.com/Creator_One" });
  const deal = await seedDeal(db, { ownerId: owner.id, personId: person });
  const accountId = await seedXAccount(db, { members: [member.id] });
  const conversationId = await seedXConversation(db, accountId, { username: "creator_one" });
  await seedXMessage(db, conversationId, {
    direction: "inbound",
    at: at("2026-11-01T10:00:00Z"),
    text: "hi there",
  });
  await seedXMessage(db, conversationId, {
    direction: "outbound",
    at: at("2026-11-01T11:00:00Z"),
    text: "here is the form",
  });
  return { owner, member, person, deal, accountId, conversationId };
}

describe("listDealXConversations", () => {
  it("lists a conversation whose participant matches an x.com URL on the deal person", async () => {
    await withTestDb(async (db) => {
      const s = await seedMatchedDeal(db);
      const rows = await listDealXConversations(db, actorOf(s.owner.id), s.deal, sig());
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        id: s.conversationId,
        accountId: s.accountId,
        participantUsername: "creator_one",
        messageCount: 2,
        snippet: "here is the form",
        lastMessageAt: "2026-11-01T11:00:00.000Z",
        isMember: false,
        archived: false,
      });
      const asMember = await listDealXConversations(db, actorOf(s.member.id), s.deal, sig());
      expect(asMember[0]?.isMember).toBe(true);
    });
  });

  it("shows the conversation to a deal viewer who is not an X account member", async () => {
    await withTestDb(async (db) => {
      const s = await seedMatchedDeal(db);
      const viewer = await seedUser(db);
      const rows = await listDealXConversations(db, actorOf(viewer.id), s.deal, sig());
      expect(rows.map((r) => r.id)).toEqual([s.conversationId]);
    });
  });

  it("ignores participants and matches only the primary person", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const main = await seedPerson(db, { ownerId: owner.id });
      const guest = await seedPerson(db, { ownerId: owner.id });
      await setXUrl(db, guest, { profile_url: "https://x.com/guest" });
      const deal = await seedDeal(db, { ownerId: owner.id, personId: main });
      await db.execute(
        sql`INSERT INTO deal_participants (deal_id, person_id) VALUES (${deal}, ${guest})`,
      );
      const accountId = await seedXAccount(db, { members: [] });
      const c = await seedXConversation(db, accountId, { username: "guest" });
      await seedXMessage(db, c, { direction: "inbound", at: at("2026-11-01T10:00:00Z") });
      expect(await listDealXConversations(db, actorOf(owner.id), deal, sig())).toEqual([]);
    });
  });

  it("does not match a lookalike domain", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const person = await seedPerson(db, { ownerId: owner.id });
      await setXUrl(db, person, { "Coupon Site": "https://wix.com/creator" });
      const deal = await seedDeal(db, { ownerId: owner.id, personId: person });
      const accountId = await seedXAccount(db, { members: [] });
      const c = await seedXConversation(db, accountId, { username: "creator" });
      await seedXMessage(db, c, { direction: "inbound", at: at("2026-11-01T10:00:00Z") });
      expect(await listDealXConversations(db, actorOf(owner.id), deal, sig())).toEqual([]);
    });
  });

  it("returns nothing for a deal or person the user cannot see", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const viewer = await seedUser(db);
      const hiddenPerson = await seedPerson(db, { ownerId: owner.id, level: "owner" });
      await setXUrl(db, hiddenPerson, { x: "https://x.com/hidden" });
      const openDeal = await seedDeal(db, { ownerId: owner.id, personId: hiddenPerson });
      const person = await seedPerson(db, { ownerId: owner.id });
      await setXUrl(db, person, { x: "https://x.com/shown" });
      const ownerDeal = await seedDeal(db, { ownerId: owner.id, personId: person, level: "owner" });
      const accountId = await seedXAccount(db, { members: [] });
      for (const username of ["hidden", "shown"]) {
        const c = await seedXConversation(db, accountId, { username });
        await seedXMessage(db, c, { direction: "inbound", at: at("2026-11-01T10:00:00Z") });
      }
      expect(await listDealXConversations(db, actorOf(viewer.id), openDeal, sig())).toEqual([]);
      expect(await listDealXConversations(db, actorOf(viewer.id), ownerDeal, sig())).toEqual([]);
      expect(await listDealXConversations(db, actorOf(owner.id), ownerDeal, sig())).toHaveLength(1);
    });
  });

  it("marks an archived conversation so the inbox link opens the archive", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const person = await seedPerson(db, { ownerId: owner.id });
      await setXUrl(db, person, { x: "https://x.com/filed" });
      const deal = await seedDeal(db, { ownerId: owner.id, personId: person });
      const accountId = await seedXAccount(db, { members: [] });
      const c = await seedXConversation(db, accountId, {
        username: "filed",
        archivedAt: at("2026-11-02T10:00:00Z"),
      });
      await seedXMessage(db, c, { direction: "inbound", at: at("2026-11-01T10:00:00Z") });
      const [row] = await listDealXConversations(db, actorOf(owner.id), deal, sig());
      expect(row?.archived).toBe(true);
    });
  });

  it("hides the snippet of an encrypted conversation without unlocked keys", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db);
      const person = await seedPerson(db, { ownerId: owner.id });
      await setXUrl(db, person, { x: "https://x.com/secret" });
      const deal = await seedDeal(db, { ownerId: owner.id, personId: person });
      const accountId = await seedXAccount(db, { members: [] });
      const c = await seedXConversation(db, accountId, { username: "secret", encrypted: true });
      await seedXMessage(db, c, { direction: "inbound", at: at("2026-11-01T10:00:00Z") });
      const [row] = await listDealXConversations(db, actorOf(owner.id), deal, sig());
      expect(row).toMatchObject({ encrypted: true, snippet: null });
    });
  });
});

describe("getDealXMessages", () => {
  it("returns the messages oldest first for a conversation matched to the deal", async () => {
    await withTestDb(async (db) => {
      const s = await seedMatchedDeal(db);
      const viewer = await seedUser(db);
      const r = await getDealXMessages(
        db,
        actorOf(viewer.id),
        { dealId: s.deal, conversationId: s.conversationId },
        sig(),
      );
      expect(r.ok && r.value.messages.map((m) => [m.direction, m.text])).toEqual([
        ["inbound", "hi there"],
        ["outbound", "here is the form"],
      ]);
    });
  });

  it("refuses a conversation that does not match the deal person", async () => {
    await withTestDb(async (db) => {
      const s = await seedMatchedDeal(db);
      const other = await seedXConversation(db, s.accountId, { username: "someone_else" });
      await seedXMessage(db, other, { direction: "inbound", at: at("2026-11-01T10:00:00Z") });
      const r = await getDealXMessages(
        db,
        actorOf(s.owner.id),
        { dealId: s.deal, conversationId: other },
        sig(),
      );
      expect(r.ok ? null : r.error.id).toBe("E_X_007");
    });
  });
});
