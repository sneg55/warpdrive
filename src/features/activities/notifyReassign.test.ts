import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { activityTypes, notifications } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import type { PermSetUser } from "@/features/permissions/effective";
import { notifyOnActivityReassigned, readAssigneeId } from "./notifyHelpers";
import { createActivity } from "./repo";

type TestDb = Parameters<Parameters<typeof withTestDb>[0]>[0];

function admin(id: string): PermSetUser {
  return { id, type: "admin", isActive: true, groupIds: new Set(), flags: new Set() };
}

async function seedActivity(db: TestDb, creatorId: string, assigneeId: string) {
  const [type] = await db.select().from(activityTypes).where(eq(activityTypes.key, "call"));
  if (!type) throw new Error("seed: no activity type 'call'");
  const r = await createActivity(
    db,
    admin(creatorId),
    {
      typeId: type.id,
      subject: "Follow up",
      dealId: null,
      dueAt: null,
      durationMinutes: null,
      personId: null,
      orgId: null,
      assigneeId,
      guestPersonIds: [],
      participantUserIds: [],
      customFields: {},
    },
    new AbortController().signal,
  );
  if (!r.ok) throw new Error("seed: activity create failed");
  return r.value;
}

async function notificationsFor(db: TestDb, userId: string) {
  return db.select().from(notifications).where(sql`user_id = ${userId}::uuid`);
}

describe("notifyOnActivityReassigned", () => {
  it("notifies the new assignee when an edit moves the activity to them", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db);
      const newAssignee = await seedUser(db);
      const activity = await seedActivity(db, actor.id, newAssignee.id);

      await notifyOnActivityReassigned(db, {
        previousAssigneeId: actor.id,
        activity,
        actorId: actor.id,
        signal: new AbortController().signal,
      });

      const rows = await notificationsFor(db, newAssignee.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.type).toBe("activity_assigned");
    });
  });

  it("stays silent when an edit keeps the same assignee", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db);
      const assignee = await seedUser(db);
      const activity = await seedActivity(db, actor.id, assignee.id);

      await notifyOnActivityReassigned(db, {
        previousAssigneeId: assignee.id,
        activity,
        actorId: actor.id,
        signal: new AbortController().signal,
      });

      expect(await notificationsFor(db, assignee.id)).toHaveLength(0);
    });
  });

  it("stays silent when the editor reassigns the activity to themselves", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db);
      const previous = await seedUser(db);
      const activity = await seedActivity(db, actor.id, actor.id);

      await notifyOnActivityReassigned(db, {
        previousAssigneeId: previous.id,
        activity,
        actorId: actor.id,
        signal: new AbortController().signal,
      });

      expect(await notificationsFor(db, actor.id)).toHaveLength(0);
    });
  });

  it("propagates a timed-out signal from the assignee lookup instead of reporting no assignee", async () => {
    await withTestDb(async (db) => {
      const actor = await seedUser(db);
      const activity = await seedActivity(db, actor.id, actor.id);
      const timedOut = AbortSignal.abort(new DOMException("timed out", "TimeoutError"));

      await expect(readAssigneeId(db, activity.id, timedOut)).rejects.toThrow("timed out");
    });
  });
});
