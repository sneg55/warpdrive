import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PermSetUser } from "@/features/permissions/effective";
import type { TestDb } from "@/test/db";

const testDbHolder: { db: TestDb | null } = { db: null };

vi.mock("@/db/client", () => ({
  get db() {
    if (testDbHolder.db === null) throw new Error("testDbHolder.db not initialized");
    return testDbHolder.db.db;
  },
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: vi.fn(() => Promise.resolve({ ok: true })),
}));
vi.mock("./reminders", () => ({ scheduleReminder: vi.fn(() => Promise.resolve()) }));

const ctxActor: { current: PermSetUser | null } = { current: null };
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ actor: ctxActor.current })),
}));

import { sql } from "drizzle-orm";
import { notifications } from "@/db/schema";
import { activityTypes } from "@/db/schema/activityTypes";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { createActivityAction, editActivityAction } from "./actions";

function holder(): TestDb {
  if (testDbHolder.db === null) throw new Error("test db not initialized");
  return testDbHolder.db;
}

async function seedType(): Promise<string> {
  const [row] = await holder()
    .db.insert(activityTypes)
    .values({ key: "reassign-call", name: "Call" })
    .returning();
  if (row === undefined) throw new Error("seed type failed");
  return row.id;
}

async function assignedNotificationsFor(userId: string) {
  return holder()
    .db.select()
    .from(notifications)
    .where(sql`user_id = ${userId}::uuid AND type = 'activity_assigned'`);
}

describe("editActivityAction reassignment", () => {
  beforeEach(async () => {
    testDbHolder.db = await makeTestDb();
    const admin = await seedUser(testDbHolder.db.db, { isAdmin: true });
    ctxActor.current = {
      id: admin.id,
      type: "admin",
      isActive: true,
      groupIds: new Set(),
      managedUserIds: new Set(),
      flags: new Set(),
    };
  });
  afterEach(async () => {
    await testDbHolder.db?.close();
    testDbHolder.db = null;
    ctxActor.current = null;
  });

  it("notifies the user an existing activity is reassigned to", async () => {
    const typeId = await seedType();
    const colleague = await seedUser(holder().db);
    const created = await createActivityAction({ typeId, subject: "Follow up" }, "csrf");
    if (!created.ok) throw new Error("seed activity failed");

    const r = await editActivityAction({ id: created.value.id, assigneeId: colleague.id }, "csrf");

    expect(r.ok).toBe(true);
    expect(await assignedNotificationsFor(colleague.id)).toHaveLength(1);
  });

  it("does not re-notify when an edit leaves the assignee unchanged", async () => {
    const typeId = await seedType();
    const colleague = await seedUser(holder().db);
    const created = await createActivityAction(
      { typeId, subject: "Follow up", assigneeId: colleague.id },
      "csrf",
    );
    if (!created.ok) throw new Error("seed activity failed");

    await editActivityAction(
      { id: created.value.id, subject: "Follow up again", assigneeId: colleague.id },
      "csrf",
    );

    expect(await assignedNotificationsFor(colleague.id)).toHaveLength(1);
  });

  it("returns a failed Result rather than throwing for a malformed id with an assignee", async () => {
    const colleague = await seedUser(holder().db);

    const r = await editActivityAction({ id: "not-a-uuid", assigneeId: colleague.id }, "csrf");

    expect(r.ok).toBe(false);
  });

  it("returns a failed Result rather than throwing when the action receives no input", async () => {
    const r = await editActivityAction(null as unknown as Parameters<typeof editActivityAction>[0]);

    expect(r.ok).toBe(false);
  });
});
