import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { comments, deals, notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { createCommentWithMentions, updateCommentWithMentions } from "./commentWithMentions";
import { createNote } from "./notesRepo";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

function actorFor(id: string): AuthUser {
  return { id, type: "regular", isActive: true, groupIds: new Set() };
}

async function seedComment(db: TestDb, signal: AbortSignal, bodyFor: (firstId: string) => string) {
  const author = await seedUser(db);
  const first = await seedUser(db, { name: "Ada" });
  const second = await seedUser(db, { name: "Grace" });
  const { pipeline, stages } = await seedPipelineWithStages(db, ["Lead"]);
  const stageId = stages[0]?.id;
  if (stageId === undefined) throw new Error("stage seed failed");
  const [deal] = await db
    .insert(deals)
    .values({
      title: "D",
      pipelineId: pipeline.id,
      stageId,
      ownerId: author.id,
      visibilityLevel: "all",
    })
    .returning();
  if (deal === undefined) throw new Error("deal seed failed");
  const actor = actorFor(author.id);
  const note = await createNote(
    db,
    actor,
    { entityType: "deal", entityId: deal.id, body: "note", pinned: false },
    signal,
  );
  if (!note.ok) throw new Error("note seed failed");
  const comment = await createCommentWithMentions(
    db,
    actor,
    { noteId: note.value.id, body: bodyFor(first.id) },
    signal,
  );
  if (!comment.ok) throw new Error("comment seed failed");
  return { actor, first, second, dealId: deal.id, commentId: comment.value.id };
}

it("notifies only the users a comment edit newly mentions", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const s = await seedComment(db, signal, (id) => `hey @[Ada](${id})`);
    const r = await updateCommentWithMentions(
      db,
      s.actor,
      s.commentId,
      `hey @[Ada](${s.first.id}) and @[Grace](${s.second.id})`,
      signal,
    );
    expect(r).toEqual({ ok: true, value: { id: s.commentId } });
    const toFirst = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, s.first.id));
    expect(toFirst).toHaveLength(1);
    const toSecond = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, s.second.id));
    expect(toSecond.map((n) => [n.type, n.entityType, n.entityId])).toEqual([
      ["mention", "deal", s.dealId],
    ]);
  });
});

it("keeps the saved comment edit when the existing mention lookup fails", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const s = await seedComment(db, signal, () => "before");
    const body = `after @[Ada](${s.first.id})`;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const lookup = vi.spyOn(db, "selectDistinct").mockImplementationOnce(() => {
      throw new Error("connection lost");
    });
    try {
      const r = await updateCommentWithMentions(db, s.actor, s.commentId, body, signal);
      expect(r).toEqual({ ok: true, value: { id: s.commentId } });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("connection lost"));
    } finally {
      lookup.mockRestore();
      warn.mockRestore();
    }
    const rows = await db.select().from(comments);
    expect(rows.map((c) => c.body)).toEqual([body]);
    expect(await db.select().from(notifications)).toHaveLength(0);
  });
});

it("does not look up mentions when the edited comment mentions nobody", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const s = await seedComment(db, signal, () => "before");
    const lookup = vi.spyOn(db, "selectDistinct");
    try {
      const r = await updateCommentWithMentions(db, s.actor, s.commentId, "after", signal);
      expect(r.ok).toBe(true);
      expect(lookup).not.toHaveBeenCalled();
    } finally {
      lookup.mockRestore();
    }
  });
});
