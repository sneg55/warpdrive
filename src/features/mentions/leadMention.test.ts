import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { leads, notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { createNoteWithMentions } from "@/features/collaboration/noteWithMentions";
import { loadEmailContext } from "@/features/notifications/email/context";
import { getFeed } from "@/features/notifications/feed";
import type { AuthUser } from "@/features/permissions/types";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

function actorFor(id: string): AuthUser {
  return { id, type: "regular", isActive: true, groupIds: new Set() };
}

async function mentionOnLeadNote(db: TestDb, visibilityLevel: "all" | "owner") {
  const signal = new AbortController().signal;
  const author = await seedUser(db);
  const target = await seedUser(db, { name: "Ada" });
  const [lead] = await db
    .insert(leads)
    .values({ title: "Acme inquiry", ownerId: author.id, visibilityLevel })
    .returning();
  if (lead === undefined) throw new Error("lead seed failed");
  const r = await createNoteWithMentions(
    db,
    actorFor(author.id),
    { entityType: "lead", entityId: lead.id, body: `hi @[Ada](${target.id})`, pinned: false },
    signal,
  );
  expect(r.ok).toBe(true);
  const rows = await db.select().from(notifications).where(eq(notifications.userId, target.id));
  return { rows, leadId: lead.id, target: actorFor(target.id), signal };
}

it("notifies a user mentioned on a lead they can see, and names the lead", async () => {
  await withTestDb(async (db) => {
    const { rows, leadId, target, signal } = await mentionOnLeadNote(db, "all");
    expect(rows.map((n) => [n.type, n.entityType, n.entityId])).toEqual([
      ["mention", "lead", leadId],
    ]);
    const feed = await getFeed(db, target, 10, signal);
    expect(feed).toHaveLength(1);
    const row = feed[0];
    if (row === undefined) throw new Error("no feed item");
    const ctx = await loadEmailContext(db, row, target, signal);
    expect(ctx.record).toEqual({ kind: "lead", name: "Acme inquiry" });
  });
});

it("does not notify a user mentioned on a lead they cannot see", async () => {
  await withTestDb(async (db) => {
    const { rows } = await mentionOnLeadNote(db, "owner");
    expect(rows).toHaveLength(0);
  });
});
