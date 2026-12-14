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

import { deals } from "@/db/schema/deals";
import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { changeOwnerAction } from "./actions";

function actorWith(id: string, flags: PermissionFlagKey[]): PermSetUser {
  return {
    id,
    type: "regular",
    isActive: true,
    groupIds: new Set(),
    managedUserIds: new Set(),
    flags: new Set(flags),
  };
}

describe("changeOwnerAction denial", () => {
  beforeEach(async () => {
    testDbHolder.db = await makeTestDb();
  });
  afterEach(async () => {
    await testDbHolder.db?.close();
    testDbHolder.db = null;
    ctxActor.current = null;
  });

  it("names deal.edit_any when the actor owns changeOwner_any but only edit_own", async () => {
    const db = testDbHolder.db!.db;
    const actor = await seedUser(db);
    const owner = await seedUser(db);
    const target = await seedUser(db);
    const p = await seedPipelineWithStages(db, ["A"]);
    const [deal] = await db
      .insert(deals)
      .values({
        title: "Deal",
        pipelineId: p.pipeline.id,
        stageId: p.stages[0]!.id,
        ownerId: owner.id,
        visibilityLevel: "all",
      })
      .returning();
    ctxActor.current = actorWith(actor.id, ["deal.changeOwner_any", "deal.edit_own"]);

    const r = await changeOwnerAction(
      {
        dealId: deal!.id,
        ownerId: target.id,
        expectedUpdatedAt: deal!.updatedAt.toISOString(),
      },
      "csrf",
    );

    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "flag", flag: "deal.edit_any" } },
    });
  });
});
