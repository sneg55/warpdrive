import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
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

import { ERROR_IDS } from "@/constants/errorIds";
import { settings } from "@/db/schema/system";
import { makeTestDb } from "@/test/db";
import { setRequireLostReasonAction } from "./lostReasonActions";

beforeAll(async () => {
  testDbHolder.db = await makeTestDb();
}, 60_000);

afterAll(async () => {
  await testDbHolder.db?.close();
});

function actor(type: "admin" | "regular"): PermSetUser {
  return {
    id: crypto.randomUUID(),
    type,
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
  };
}

async function requireLostReason(): Promise<boolean | undefined> {
  const [row] = await testDbHolder.db!.db.select().from(settings).where(eq(settings.id, true));
  return row?.requireLostReason;
}

it("denies a regular user and leaves the setting off", async () => {
  ctxActor.current = actor("regular");
  const r = await setRequireLostReasonAction({ enabled: true }, "csrf");
  expect(r).toEqual({
    ok: false,
    error: { id: ERROR_IDS.PERM_DENIED, denial: { kind: "flag", flag: "permissions.manage" } },
  });
  expect(await requireLostReason()).not.toBe(true);
});

it("lets an admin turn the requirement on and off", async () => {
  ctxActor.current = actor("admin");
  expect(await setRequireLostReasonAction({ enabled: true }, "csrf")).toEqual({ ok: true });
  expect(await requireLostReason()).toBe(true);
  expect(await setRequireLostReasonAction({ enabled: false }, "csrf")).toEqual({ ok: true });
  expect(await requireLostReason()).toBe(false);
});
