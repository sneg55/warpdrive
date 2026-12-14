import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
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

import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { createSavedFilterAction } from "./serverActions";

describe("createSavedFilterAction denial", () => {
  beforeEach(async () => {
    testDbHolder.db = await makeTestDb();
  });
  afterEach(async () => {
    await testDbHolder.db?.close();
    testDbHolder.db = null;
    ctxActor.current = null;
  });

  it("names filter.share when sharing without it", async () => {
    const user = await seedUser(testDbHolder.db!.db);
    const flags: PermissionFlagKey[] = [];
    ctxActor.current = {
      id: user.id,
      type: "regular",
      isActive: true,
      groupIds: new Set(),
      managedUserIds: new Set(),
      flags: new Set(flags),
    };
    const r = await createSavedFilterAction(
      {
        name: "Mine",
        targetEntity: "deal",
        definition: { conditions: [] },
        isShared: true,
      },
      "csrf",
    );
    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "flag", flag: "filter.share" } },
    });
  });
});
