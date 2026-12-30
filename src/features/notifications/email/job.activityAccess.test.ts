import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { SystemMessage } from "@/features/email/sendSystem";
import { ok } from "@/types/result";
import { runEmailNotificationJob } from "./job";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

async function parentlessActivity(db: TestDb, ownerId: string, assigneeId: string) {
  const row = (
    await db.execute(
      sql`INSERT INTO activities (type_id, subject, owner_id, assignee_id, note)
          SELECT id, 'Board prep', ${ownerId}, ${assigneeId}, '<p>Confidential agenda</p>'
          FROM activity_types WHERE key = 'call' RETURNING id`,
    )
  ).rows[0] as { id: string } | undefined;
  if (row === undefined) throw new Error("seed: activity insert failed");
  return row.id;
}

async function sendAssigned(db: TestDb, recipientId: string, actorId: string, activityId: string) {
  await db.execute(
    sql`INSERT INTO email_accounts (user_id, email_address, status)
        VALUES (${recipientId}, ${`mb-${recipientId}@example.com`}, 'connected')`,
  );
  const [n] = await db
    .insert(notifications)
    .values({
      userId: recipientId,
      type: "activity_assigned",
      entityType: null,
      entityId: null,
      actorId,
      payload: { activityId, subject: "Board prep" },
    })
    .returning();
  if (n === undefined) throw new Error("notification insert failed");
  const sent: SystemMessage[] = [];
  await runEmailNotificationJob(db, { notificationId: n.id }, new AbortController().signal, {
    send: (_acct, msg) => {
      sent.push(msg);
      return Promise.resolve(ok({ providerMessageId: "x" }));
    },
  });
  const msg = sent[0];
  if (msg === undefined) throw new Error("no email was sent");
  return msg;
}

describe("activity details respect activity visibility", () => {
  it("shows a parentless activity's details to its assignee", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db, { name: "Nick Hale" });
      const assignee = await seedUser(db);
      const activityId = await parentlessActivity(db, actor.id, assignee.id);

      const msg = await sendAssigned(db, assignee.id, actor.id, activityId);

      expect(msg.bodyText).toContain("Note: Confidential agenda");
    });
  }, 60_000);

  it("withholds an activity's details from a recipient who cannot see it", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db, { name: "Nick Hale" });
      const outsider = await seedUser(db);
      const activityId = await parentlessActivity(db, actor.id, actor.id);

      const msg = await sendAssigned(db, outsider.id, actor.id, activityId);

      expect(msg.bodyText).not.toContain("Confidential agenda");
      expect(msg.subject).not.toContain("Board prep");
    });
  }, 60_000);
});
