import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PermSetUser } from "@/features/permissions/effective";
import type { TestDb } from "@/test/db";

const harness = vi.hoisted(() => ({
  db: null as TestDb | null,
  actor: null as PermSetUser | null,
}));

vi.mock("@/db/client", () => ({
  get db() {
    return harness.db?.db;
  },
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: true }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor }),
}));

import { ERROR_IDS } from "@/constants/errorIds";
import { settings } from "@/db/schema/system";
import { isSchedulerOn } from "@/features/scheduling/companySwitch";
import { makeTestDb } from "@/test/db";
import { setSchedulerEnabledAction } from "./schedulerActions";
import { updateSettings } from "./settingsRepo";

let h: TestDb;
const signal = new AbortController().signal;

beforeAll(async () => {
  h = await makeTestDb();
  harness.db = h;
}, 60_000);
afterAll(async () => {
  await h.close();
});

function signInAs(type: "admin" | "regular"): void {
  harness.actor = {
    id: crypto.randomUUID(),
    type,
    isActive: true,
    groupIds: new Set(),
    flags: new Set(),
  };
}

it("is on before anyone has saved a setting, and after an unrelated one is saved", async () => {
  await h.db.delete(settings).where(eq(settings.id, true));
  expect(await isSchedulerOn(h.db, signal)).toBe(true);
  await updateSettings(h.db, { companyName: "Acme" }, signal);
  expect(await isSchedulerOn(h.db, signal)).toBe(true);
});

it("cannot be turned off by a regular user", async () => {
  signInAs("regular");
  expect(await setSchedulerEnabledAction({ enabled: false }, "csrf")).toEqual({
    ok: false,
    error: { id: ERROR_IDS.PERM_DENIED, denial: { kind: "flag", flag: "permissions.manage" } },
  });
  expect(await isSchedulerOn(h.db, signal)).toBe(true);
});

it("is turned off and on by an admin", async () => {
  signInAs("admin");
  expect(await setSchedulerEnabledAction({ enabled: false }, "csrf")).toEqual({ ok: true });
  expect(await isSchedulerOn(h.db, signal)).toBe(false);
  expect(await setSchedulerEnabledAction({ enabled: true }, "csrf")).toEqual({ ok: true });
  expect(await isSchedulerOn(h.db, signal)).toBe(true);
});
