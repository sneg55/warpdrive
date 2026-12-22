import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import { mentions, notes, notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { AuthUser } from "@/features/permissions/types";
import { createNoteWithMentions, updateNoteWithMentions } from "./noteWithMentions";

function actorFor(id: string): AuthUser {
  return { id, type: "regular", isActive: true, groupIds: new Set() };
}

async function seedDeal(
  db: Parameters<Parameters<typeof withTestDb>[0]>[0],
  ownerId: string,
  visibilityLevel: "all" | "owner",
): Promise<string> {
  const { pipeline, stages } = await seedPipelineWithStages(db, ["Open"]);
  const stage = stages[0];
  if (stage === undefined) throw new Error("seedDeal: no stage returned");
  const row = (
    await db.execute(sql`
      INSERT INTO deals (title, pipeline_id, stage_id, owner_id, visibility_level)
      VALUES ('Test Deal', ${pipeline.id}, ${stage.id}, ${ownerId}, ${visibilityLevel})
      RETURNING id
    `)
  ).rows[0] as { id: string } | undefined;
  if (row === undefined) throw new Error("seedDeal: insert returned no rows");
  return row.id;
}

describe("createNoteWithMentions", () => {
  it("fires a mention notification when the mentioned user can see the deal", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const mentioned = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;

      const r = await createNoteWithMentions(
        db,
        actorFor(author.id),
        {
          entityType: "deal",
          entityId: dealId,
          body: `hello @[${mentioned.name}](${mentioned.id})`,
          pinned: false,
        },
        signal,
      );

      expect(r.ok).toBe(true);

      const mentionRows = await db
        .select()
        .from(mentions)
        .where(sql`mentioned_user_id = ${mentioned.id}::uuid`);
      expect(mentionRows).toHaveLength(1);

      const notifRows = await db
        .select()
        .from(notifications)
        .where(sql`user_id = ${mentioned.id}::uuid`);
      expect(notifRows).toHaveLength(1);
      expect(notifRows[0]?.type).toBe("mention");
      expect(notifRows[0]?.entityType).toBe("deal");
      expect(notifRows[0]?.entityId).toBe(dealId);
    });
  });

  it("creates no notification when the mentioned user cannot see the deal (visibility suppression)", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const mentioned = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "owner");
      const signal = new AbortController().signal;

      const r = await createNoteWithMentions(
        db,
        actorFor(author.id),
        {
          entityType: "deal",
          entityId: dealId,
          body: `secret @[${mentioned.name}](${mentioned.id})`,
          pinned: false,
        },
        signal,
      );

      expect(r.ok).toBe(true);

      const notifRows = await db
        .select()
        .from(notifications)
        .where(sql`user_id = ${mentioned.id}::uuid`);
      expect(notifRows).toHaveLength(0);
    });
  });

  it("succeeds with no mention rows and no notifications when body has no @mention tokens", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;

      const r = await createNoteWithMentions(
        db,
        actorFor(author.id),
        {
          entityType: "deal",
          entityId: dealId,
          body: "plain note without any mentions",
          pinned: false,
        },
        signal,
      );

      expect(r.ok).toBe(true);

      const mentionRows = await db.select().from(mentions);
      expect(mentionRows).toHaveLength(0);

      const notifRows = await db.select().from(notifications);
      expect(notifRows).toHaveLength(0);
    });
  });

  it("notifies a newly mentioned user when a note is updated", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const mentioned = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;

      const created = await createNoteWithMentions(
        db,
        actorFor(author.id),
        {
          entityType: "deal",
          entityId: dealId,
          body: "plain note",
          pinned: false,
        },
        signal,
      );
      if (!created.ok) throw new Error("setup failed");

      const r = await updateNoteWithMentions(
        db,
        actorFor(author.id),
        created.value.id,
        `hello @[${mentioned.name}](${mentioned.id})`,
        signal,
      );
      expect(r.ok).toBe(true);

      const mentionRows = await db
        .select()
        .from(mentions)
        .where(sql`mentioned_user_id = ${mentioned.id}::uuid`);
      expect(mentionRows).toHaveLength(1);

      const notifRows = await db
        .select()
        .from(notifications)
        .where(sql`user_id = ${mentioned.id}::uuid`);
      expect(notifRows).toHaveLength(1);
      expect(notifRows[0]?.type).toBe("mention");
      expect(notifRows[0]?.entityId).toBe(dealId);
    });
  });

  it("only notifies newly mentioned users when editing a note with existing mentions", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const first = await seedUser(db);
      const second = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;

      const created = await createNoteWithMentions(
        db,
        actorFor(author.id),
        {
          entityType: "deal",
          entityId: dealId,
          body: `hello @[${first.name}](${first.id})`,
          pinned: false,
        },
        signal,
      );
      if (!created.ok) throw new Error("setup failed");

      const firstEdit = await updateNoteWithMentions(
        db,
        actorFor(author.id),
        created.value.id,
        `hello again @[${first.name}](${first.id})`,
        signal,
      );
      expect(firstEdit.ok).toBe(true);

      const firstNotifsAfterEdit = await db
        .select()
        .from(notifications)
        .where(sql`user_id = ${first.id}::uuid`);
      expect(firstNotifsAfterEdit).toHaveLength(1);

      const secondEdit = await updateNoteWithMentions(
        db,
        actorFor(author.id),
        created.value.id,
        `hello @[${first.name}](${first.id}) and @[${second.name}](${second.id})`,
        signal,
      );
      expect(secondEdit.ok).toBe(true);

      const firstNotifsAfterSecondEdit = await db
        .select()
        .from(notifications)
        .where(sql`user_id = ${first.id}::uuid`);
      expect(firstNotifsAfterSecondEdit).toHaveLength(1);

      const secondNotifs = await db
        .select()
        .from(notifications)
        .where(sql`user_id = ${second.id}::uuid`);
      expect(secondNotifs).toHaveLength(1);
      expect(secondNotifs[0]?.type).toBe("mention");

      const mentionRows = await db.select().from(mentions);
      expect(mentionRows).toHaveLength(2);
    });
  });

  it("keeps the saved note and notifies nobody when the existing mention lookup fails", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const mentioned = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;

      const created = await createNoteWithMentions(
        db,
        actorFor(author.id),
        { entityType: "deal", entityId: dealId, body: "before", pinned: false },
        signal,
      );
      if (!created.ok) throw new Error("setup failed");

      const body = `after @[${mentioned.name}](${mentioned.id})`;
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const lookup = vi.spyOn(db, "selectDistinct").mockImplementationOnce(() => {
        throw new Error("connection lost");
      });
      try {
        const r = await updateNoteWithMentions(
          db,
          actorFor(author.id),
          created.value.id,
          body,
          signal,
        );
        expect(r).toMatchObject({ ok: true, value: { id: created.value.id } });
        expect(lookup).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith(expect.stringContaining("connection lost"));
      } finally {
        lookup.mockRestore();
        warn.mockRestore();
      }

      const noteRows = await db.select().from(notes);
      expect(noteRows.map((n) => n.body)).toEqual([body]);
      expect(await db.select().from(notifications)).toHaveLength(0);
    });
  });
});

describe("note rows returned to callers", () => {
  it("createNoteWithMentions returns the created note row", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;

      const r = await createNoteWithMentions(
        db,
        actorFor(author.id),
        { entityType: "deal", entityId: dealId, body: "row please", pinned: true },
        signal,
      );

      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.id).toBeTruthy();
      expect(r.value.body).toBe("row please");
      expect(r.value.pinned).toBe(true);
      expect(r.value.entityType).toBe("deal");
      expect(r.value.createdAt).toBeInstanceOf(Date);
    });
  });

  it("updateNoteWithMentions writes body and pinned together and returns the updated row", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;
      const created = await createNoteWithMentions(
        db,
        actorFor(author.id),
        { entityType: "deal", entityId: dealId, body: "before", pinned: false },
        signal,
      );
      if (!created.ok) throw new Error("setup failed");

      const r = await updateNoteWithMentions(
        db,
        actorFor(author.id),
        created.value.id,
        "after",
        signal,
        { pinned: true },
      );

      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.body).toBe("after");
      expect(r.value.pinned).toBe(true);
    });
  });

  it("updateNoteWithMentions leaves the pin unchanged when pinned is omitted", async () => {
    await withTestDb(async (db) => {
      const author = await seedUser(db);
      const dealId = await seedDeal(db, author.id, "all");
      const signal = new AbortController().signal;
      const created = await createNoteWithMentions(
        db,
        actorFor(author.id),
        { entityType: "deal", entityId: dealId, body: "before", pinned: true },
        signal,
      );
      if (!created.ok) throw new Error("setup failed");

      const r = await updateNoteWithMentions(
        db,
        actorFor(author.id),
        created.value.id,
        "after",
        signal,
      );

      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.pinned).toBe(true);
    });
  });
});
