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

const ctxActor: { current: PermSetUser | null } = { current: null };
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ actor: ctxActor.current })),
}));

import { persons } from "@/db/schema";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { updatePersonAction } from "./actions";

function holder(): TestDb {
  if (testDbHolder.db === null) throw new Error("test db not initialized");
  return testDbHolder.db;
}

async function seedPersonOwnedBy(ownerId: string): Promise<string> {
  const [row] = await holder()
    .db.insert(persons)
    .values({ name: "Report Person", ownerId, visibilityLevel: "all" })
    .returning({ id: persons.id });
  if (row === undefined) throw new Error("seed person failed");
  return row.id;
}

describe("updatePersonAction manager scope", () => {
  beforeEach(async () => {
    testDbHolder.db = await makeTestDb();
  });
  afterEach(async () => {
    await testDbHolder.db?.close();
    testDbHolder.db = null;
    ctxActor.current = null;
  });

  it("lets a manager holding contact.edit_own and contact.edit_team edit a report's person", async () => {
    const manager = await seedUser(holder().db);
    const report = await seedUser(holder().db);
    const personId = await seedPersonOwnedBy(report.id);
    ctxActor.current = {
      id: manager.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      managedUserIds: new Set([report.id]),
      flags: new Set(["contact.edit_own", "contact.edit_team"]),
    };

    const r = await updatePersonAction({ id: personId, name: "Renamed" }, "csrf");

    expect(r.ok).toBe(true);
  });

  it("names contact.edit_team for a manager who only holds contact.edit_own", async () => {
    const manager = await seedUser(holder().db);
    const report = await seedUser(holder().db);
    const personId = await seedPersonOwnedBy(report.id);
    ctxActor.current = {
      id: manager.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      managedUserIds: new Set([report.id]),
      flags: new Set(["contact.edit_own"]),
    };

    const r = await updatePersonAction({ id: personId, name: "Renamed" }, "csrf");

    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "flag", flag: "contact.edit_team" } },
    });
  });
});
