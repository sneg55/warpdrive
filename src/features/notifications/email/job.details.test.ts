import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import type { NotificationType } from "@/constants/notificationTypes";
import { notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import type { SystemMessage } from "@/features/email/sendSystem";
import { setPreference } from "@/features/notifications/preferences";
import { ok } from "@/types/result";
import { runEmailNotificationJob } from "./job";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function one<T>(db: TestDb, q: ReturnType<typeof sql>): Promise<T> {
  const row = (await db.execute(q)).rows[0] as T | undefined;
  if (row === undefined) throw new Error("insert returned no rows");
  return row;
}

async function mailbox(db: TestDb, userId: string): Promise<string> {
  const r = await one<{ id: string }>(
    db,
    sql`INSERT INTO email_accounts (user_id, email_address, status)
        VALUES (${userId}, ${`mb-${userId}@example.com`}, 'connected') RETURNING id`,
  );
  return r.id;
}

async function deal(db: TestDb, ownerId: string, title: string, value: string | null) {
  const { pipeline, stages } = await seedPipelineWithStages(db, ["Open"]);
  const stageId = stages[0]?.id;
  return one<{ id: string }>(
    db,
    sql`INSERT INTO deals (title, value, pipeline_id, stage_id, owner_id, visibility_level)
        VALUES (${title}, ${value}, ${pipeline.id}, ${stageId}, ${ownerId}, 'all') RETURNING id`,
  );
}

async function person(db: TestDb, ownerId: string, name: string, level: "owner" | "all") {
  return one<{ id: string }>(
    db,
    sql`INSERT INTO persons (name, owner_id, visibility_level)
        VALUES (${name}, ${ownerId}, ${level}) RETURNING id`,
  );
}

async function notify(
  db: TestDb,
  values: {
    userId: string;
    type: NotificationType;
    entityType: string | null;
    entityId: string | null;
    actorId: string | null;
    payload: Record<string, unknown>;
  },
): Promise<SystemMessage> {
  const [n] = await db.insert(notifications).values(values).returning();
  if (n === undefined) throw new Error("notification insert failed");
  const calls: SystemMessage[] = [];
  const r = await runEmailNotificationJob(
    db,
    { notificationId: n.id },
    new AbortController().signal,
    {
      send: (_acct, msg) => {
        calls.push(msg);
        return Promise.resolve(ok({ providerMessageId: "x" }));
      },
    },
  );
  expect(r.ok).toBe(true);
  const msg = calls[0];
  if (msg === undefined) throw new Error("no email was sent");
  return msg;
}

describe("notification email details", () => {
  it("describes an assigned activity and hides a linked person the assignee cannot see", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db, { name: "Nick Hale" });
      const assignee = await seedUser(db, { name: "Alice" });
      await mailbox(db, assignee.id);
      await db.execute(
        sql`INSERT INTO user_preferences (user_id, timezone) VALUES (${assignee.id}, 'Europe/Berlin')`,
      );
      const d = await deal(db, actor.id, "Acme partnership", null);
      const hidden = await person(db, actor.id, "Secret Sam", "owner");
      const type = await one<{ id: string }>(
        db,
        sql`INSERT INTO activity_types (key, name) VALUES ('call-x', 'Call') RETURNING id`,
      );
      const act = await one<{ id: string }>(
        db,
        sql`INSERT INTO activities (type_id, subject, due_at, owner_id, assignee_id, deal_id, person_id, note)
            VALUES (${type.id}, 'Intro with Acme', '2026-12-08T14:00:00Z', ${actor.id}, ${assignee.id},
                    ${d.id}, ${hidden.id}, '<p>Discuss <b>pricing</b></p>') RETURNING id`,
      );

      const msg = await notify(db, {
        userId: assignee.id,
        type: "activity_assigned",
        entityType: "deal",
        entityId: d.id,
        actorId: actor.id,
        payload: { activityId: act.id, subject: "Intro with Acme" },
      });

      expect(msg.subject).toBe("Nick Hale assigned you a call: Intro with Acme");
      expect(msg.bodyText).toContain("Due: Tue, Dec 8, 2026, 3:00 PM (Europe/Berlin)");
      expect(msg.bodyText).toContain("Deal: Acme partnership");
      expect(msg.bodyText).toContain("Note: Discuss pricing");
      expect(msg.bodyText).not.toContain("Secret Sam");
      expect(msg.bodyHtml).not.toContain("Secret Sam");
    });
  }, 60_000);

  it("names a won deal and its value in the base currency", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db, { name: "Nick Hale" });
      const owner = await seedUser(db, { name: "Olga" });
      await mailbox(db, owner.id);
      const d = await deal(db, owner.id, "Acme partnership", "12000.00");

      const msg = await notify(db, {
        userId: owner.id,
        type: "deal_won",
        entityType: "deal",
        entityId: d.id,
        actorId: actor.id,
        payload: { status: "won" },
      });

      expect(msg.subject).toBe("Deal won: Acme partnership");
      expect(msg.bodyText).toContain("Nick Hale marked Acme partnership as won.");
      expect(msg.bodyText).toMatch(/Value: \S*12,000/);
    });
  }, 60_000);

  it("quotes the note a mention came from, with mention tokens readable", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db, { name: "Nick Hale" });
      const target = await seedUser(db, { name: "Alice" });
      await mailbox(db, target.id);
      const p = await person(db, actor.id, "Jane Doe", "all");
      const note = await one<{ id: string }>(
        db,
        sql`INSERT INTO notes (entity_type, entity_id, body, author_id)
            VALUES ('person', ${p.id}, ${`<p>@[Alice](${target.id}) please call her</p>`}, ${actor.id})
            RETURNING id`,
      );

      const msg = await notify(db, {
        userId: target.id,
        type: "mention",
        entityType: "person",
        entityId: p.id,
        actorId: actor.id,
        payload: { source: "note", sourceId: note.id, display: "Alice" },
      });

      expect(msg.subject).toBe("Nick Hale mentioned you on Jane Doe");
      expect(msg.bodyText).toContain("Note: @Alice please call her");
    });
  }, 60_000);

  it("quotes the reply on a comment reply", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db, { name: "Nick Hale" });
      const author = await seedUser(db, { name: "Alice" });
      await mailbox(db, author.id);
      const p = await person(db, author.id, "Jane Doe", "all");
      const note = await one<{ id: string }>(
        db,
        sql`INSERT INTO notes (entity_type, entity_id, body, author_id)
            VALUES ('person', ${p.id}, '<p>Call her</p>', ${author.id}) RETURNING id`,
      );
      const comment = await one<{ id: string }>(
        db,
        sql`INSERT INTO comments (note_id, body, author_id)
            VALUES (${note.id}, 'Done, she agreed', ${actor.id}) RETURNING id`,
      );

      const msg = await notify(db, {
        userId: author.id,
        type: "comment_reply",
        entityType: "person",
        entityId: p.id,
        actorId: actor.id,
        payload: { noteId: note.id, commentId: comment.id },
      });

      expect(msg.subject).toBe("Nick Hale replied to a comment on Jane Doe");
      expect(msg.bodyText).toContain("Comment: Done, she agreed");
    });
  }, 60_000);

  it("names the tracked email and its recipients on an open", async () => {
    await withTestDb(async (db) => {
      const owner = await seedUser(db, { name: "Olga" });
      const accountId = await mailbox(db, owner.id);
      await setPreference(
        db,
        owner.id,
        "email_open",
        { inApp: true, email: true },
        new AbortController().signal,
      );
      const thread = await one<{ id: string }>(
        db,
        sql`INSERT INTO email_threads (provider_thread_id, account_id, subject)
            VALUES ('t-1', ${accountId}, 'Proposal') RETURNING id`,
      );
      const message = await one<{ id: string }>(
        db,
        sql`INSERT INTO email_messages (thread_id, account_id, provider_message_id, direction, from_email, to_emails, subject, sent_by_user_id)
            VALUES (${thread.id}, ${accountId}, 'g-1', 'outbound', 'olga@example.com',
                    '["cto@acme.com"]'::jsonb, 'Proposal', ${owner.id}) RETURNING id`,
      );

      const msg = await notify(db, {
        userId: owner.id,
        type: "email_open",
        entityType: "email_message",
        entityId: message.id,
        actorId: null,
        payload: { threadId: thread.id, eventId: "e1" },
      });

      expect(msg.subject).toBe("Your email was opened: Proposal");
      expect(msg.bodyText).toContain("To: cto@acme.com");
    });
  }, 60_000);
});
