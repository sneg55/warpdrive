import { expect, it } from "vitest";
import { deals } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import {
  createNote,
  getNoteForViewer,
  listNotes,
  listNotesPage,
  softDeleteNote,
  togglePin,
  updateNote,
} from "./notesRepo";

function actorFor(id: string): AuthUser {
  return { id, type: "regular", isActive: true, groupIds: new Set() };
}

async function seedDeal(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  ownerId: string,
  visibilityLevel: "owner" | "all",
): Promise<{ id: string }> {
  const pipe = await seedPipelineWithStages(db, ["Lead"]);
  const stage = pipe.stages[0];
  if (stage === undefined) throw new Error("stage seed failed");
  const [deal] = await db
    .insert(deals)
    .values({
      title: "D",
      pipelineId: pipe.pipeline.id,
      stageId: stage.id,
      ownerId,
      visibilityLevel,
    })
    .returning();
  if (deal === undefined) throw new Error("deal seed failed");
  return deal;
}

it("creates notes and lists pinned first", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const deal = await seedDeal(db, user.id, "all");

    const a = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "first", pinned: false },
      signal,
    );
    const b = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "second", pinned: false },
      signal,
    );
    if (a.ok === false || b.ok === false) throw new Error("setup failed");

    const pinResult = await togglePin(db, actor, b.value.id, true, signal);
    expect(pinResult.ok).toBe(true);

    const list = await listNotes(db, "deal", deal.id, signal);
    expect(list[0]?.body).toBe("second");
    expect(list[0]?.pinned).toBe(true);
  });
});

it("resolves the note author's display name (actorName) via the users join", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const author = await seedUser(db, { name: "Ada Lovelace" });
    const actor = actorFor(author.id);
    const deal = await seedDeal(db, author.id, "all");

    const created = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "authored", pinned: false },
      signal,
    );
    if (created.ok === false) throw new Error("setup failed");

    const list = await listNotes(db, "deal", deal.id, signal);
    expect(list[0]?.actorName).toBe("Ada Lovelace");
  });
});

it("rejects a note whose parent the actor cannot see (404-shape)", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const owner = await seedUser(db);
    const other = await seedUser(db);
    const actor = actorFor(other.id);
    const hidden = await seedDeal(db, owner.id, "owner");

    const r = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: hidden.id, body: "x", pinned: false },
      signal,
    );
    expect(r.ok).toBe(false);
    if (r.ok === false) expect(r.error.id).toBe("E_DEAL_001");
  });
});

it("updates a note body", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const deal = await seedDeal(db, user.id, "all");
    const created = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "before", pinned: false },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const res = await updateNote(db, actor, created.value.id, "after", signal);
    expect(res.ok).toBe(true);

    const listed = await listNotes(db, "deal", deal.id, signal);
    expect(listed[0]?.body).toBe("after");
  });
});

it("soft-deletes a note so it stops listing", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const deal = await seedDeal(db, user.id, "all");
    const created = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "doomed", pinned: false },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const res = await softDeleteNote(db, actor, created.value.id, signal);
    expect(res.ok).toBe(true);

    const listed = await listNotes(db, "deal", deal.id, signal);
    expect(listed).toHaveLength(0);
  });
});

it("returns NOTE_NOT_FOUND updating a missing note", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const res = await updateNote(db, actor, "00000000-0000-0000-0000-000000000000", "x", signal);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.id).toBe("E_NOTE_001");
  });
});

it("rejects updateNote when the actor cannot see the note's parent (404-shape)", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const owner = await seedUser(db);
    const other = await seedUser(db);
    const hidden = await seedDeal(db, owner.id, "owner");
    const created = await createNote(
      db,
      actorFor(owner.id),
      { entityType: "deal", entityId: hidden.id, body: "secret", pinned: false },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const res = await updateNote(db, actorFor(other.id), created.value.id, "hacked", signal);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.id).toBe("E_DEAL_001");

    const listed = await listNotes(db, "deal", hidden.id, signal);
    expect(listed[0]?.body).toBe("secret");
  });
});

it("rejects softDeleteNote when the actor cannot see the note's parent (404-shape)", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const owner = await seedUser(db);
    const other = await seedUser(db);
    const hidden = await seedDeal(db, owner.id, "owner");
    const created = await createNote(
      db,
      actorFor(owner.id),
      { entityType: "deal", entityId: hidden.id, body: "keep", pinned: false },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const res = await softDeleteNote(db, actorFor(other.id), created.value.id, signal);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.id).toBe("E_DEAL_001");

    const listed = await listNotes(db, "deal", hidden.id, signal);
    expect(listed).toHaveLength(1);
  });
});

it("updateNote writes body and pinned in one call when pinned is given", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const deal = await seedDeal(db, user.id, "all");
    const created = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "before", pinned: false },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const res = await updateNote(db, actor, created.value.id, "after", signal, { pinned: true });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.body).toBe("after");
    expect(res.value.pinned).toBe(true);
  });
});

it("updateNote leaves the pin unchanged when pinned is omitted", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const deal = await seedDeal(db, user.id, "all");
    const created = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "before", pinned: true },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const res = await updateNote(db, actor, created.value.id, "after", signal);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.pinned).toBe(true);
  });
});

it("getNoteForViewer returns the note when its parent is visible", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const deal = await seedDeal(db, user.id, "all");
    const created = await createNote(
      db,
      actor,
      { entityType: "deal", entityId: deal.id, body: "readable", pinned: false },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const res = await getNoteForViewer(db, actor, created.value.id, signal);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.id).toBe(created.value.id);
    expect(res.value.body).toBe("readable");
  });
});

it("getNoteForViewer answers NOTE_NOT_FOUND for a missing, deleted, or invisible note", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const owner = await seedUser(db);
    const other = await seedUser(db);
    const visibleDeal = await seedDeal(db, owner.id, "all");
    const hiddenDeal = await seedDeal(db, owner.id, "owner");

    const created = await createNote(
      db,
      actorFor(owner.id),
      { entityType: "deal", entityId: hiddenDeal.id, body: "secret", pinned: false },
      signal,
    );
    if (!created.ok) throw new Error("seed note failed");

    const missing = await getNoteForViewer(
      db,
      actorFor(owner.id),
      "00000000-0000-0000-0000-000000000000",
      signal,
    );
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.id).toBe("E_NOTE_001");

    const deleted = await createNote(
      db,
      actorFor(owner.id),
      { entityType: "deal", entityId: visibleDeal.id, body: "gone", pinned: false },
      signal,
    );
    if (!deleted.ok) throw new Error("seed note failed");
    await softDeleteNote(db, actorFor(owner.id), deleted.value.id, signal);
    const gone = await getNoteForViewer(db, actorFor(owner.id), deleted.value.id, signal);
    expect(gone.ok).toBe(false);
    if (!gone.ok) expect(gone.error.id).toBe("E_NOTE_001");

    const invisible = await getNoteForViewer(db, actorFor(other.id), created.value.id, signal);
    expect(invisible.ok).toBe(false);
    if (!invisible.ok) expect(invisible.error.id).toBe("E_NOTE_001");
  });
});

it("listNotesPage applies start and limit keeping pinned-first newest-first order", async () => {
  await withTestDb(async (db) => {
    const signal = new AbortController().signal;
    const user = await seedUser(db);
    const actor = actorFor(user.id);
    const deal = await seedDeal(db, user.id, "all");

    const ids: string[] = [];
    for (const [index, body] of ["n1", "n2", "n3", "n4"].entries()) {
      const created = await createNote(
        db,
        actor,
        { entityType: "deal", entityId: deal.id, body, pinned: false },
        signal,
        { createdAtOverride: new Date(Date.UTC(2026, 0, 1 + index)) },
      );
      if (!created.ok) throw new Error("seed note failed");
      ids.push(created.value.id);
    }
    const pinned = await togglePin(db, actor, ids[1] ?? "", true, signal);
    expect(pinned.ok).toBe(true);

    const page0 = await listNotesPage(db, "deal", deal.id, 0, 2, signal);
    expect(page0.map((n) => n.body)).toEqual(["n2", "n4"]);

    const page1 = await listNotesPage(db, "deal", deal.id, 2, 2, signal);
    expect(page1.map((n) => n.body)).toEqual(["n3", "n1"]);
  });
});
