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

import { seedPipelineWithStages, seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import { createDealAction } from "./createDealAction";
import { seedVisibilityGroup } from "./visibility.test-helpers";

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

describe("createDealAction denial", () => {
  beforeEach(async () => {
    testDbHolder.db = await makeTestDb();
  });
  afterEach(async () => {
    await testDbHolder.db?.close();
    testDbHolder.db = null;
    ctxActor.current = null;
  });

  it("names deal.create when the actor lacks it", async () => {
    const db = testDbHolder.db!.db;
    const user = await seedUser(db);
    const p = await seedPipelineWithStages(db, ["A"]);
    ctxActor.current = actorWith(user.id, []);
    const r = await createDealAction(
      { title: "D", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id } as never,
      "csrf",
    );
    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "flag", flag: "deal.create" } },
    });
  });

  it("names the pipeline_group reason for a pipeline limited to another group", async () => {
    const db = testDbHolder.db!.db;
    const user = await seedUser(db);
    const group = await seedVisibilityGroup(testDbHolder.db!, "Sales");
    const p = await seedPipelineWithStages(db, ["A"], { visibilityGroupId: group.id });
    ctxActor.current = actorWith(user.id, ["deal.create"]);
    const r = await createDealAction(
      { title: "D", pipelineId: p.pipeline.id, stageId: p.stages[0]!.id } as never,
      "csrf",
    );
    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "reason", reason: "pipeline_group" } },
    });
  });
});
