import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { PermissionFlagKey } from "@/constants/permissionFlags";
import type { PermSetUser } from "@/features/permissions/effective";
import type { TestDb } from "@/test/db";

const harness = vi.hoisted(() => ({
  db: null as TestDb | null,
  actor: null as PermSetUser | null,
  csrfOk: true,
}));

vi.mock("@/db/client", () => ({
  get db() {
    return harness.db?.db;
  },
}));
vi.mock("@/features/identity/actions/shared", () => ({
  guardCsrf: () => Promise.resolve({ ok: harness.csrfOk }),
}));
vi.mock("@/server/trpc/context", () => ({
  createContext: () => Promise.resolve({ actor: harness.actor }),
}));

import { ERROR_IDS } from "@/constants/errorIds";
import { settings } from "@/db/schema/system";
import { makeTestDb } from "@/test/db";
import { isStageAddDealOn } from "./readStageAddDeal";
import { updateSettings } from "./settingsRepo";
import { setStageAddDealEnabledAction } from "./stageAddDealActions";

let h: TestDb;
const signal = new AbortController().signal;
const MIGRATION = new URL("../../../drizzle/0103_stage_add_deal_enabled.sql", import.meta.url);

beforeAll(async () => {
  h = await makeTestDb();
  harness.db = h;
}, 60_000);
beforeEach(async () => {
  harness.csrfOk = true;
  await h.db.delete(settings).where(eq(settings.id, true));
});
afterAll(async () => {
  await h.close();
});

function signInAs(type: "admin" | "regular", flags: PermissionFlagKey[] = []): void {
  harness.actor = {
    id: crypto.randomUUID(),
    type,
    isActive: true,
    groupIds: new Set(),
    flags: new Set(flags),
  };
}

it("is on for a settings row that existed before the upgrade", async () => {
  await h.db.execute(sql`alter table settings drop column stage_add_deal_enabled`);
  await h.db.execute(sql`insert into settings (id) values (true)`);
  await h.db.execute(sql.raw(readFileSync(MIGRATION, "utf8")));
  expect(await isStageAddDealOn(h.db, signal)).toBe(true);
});

it("is on before anyone has saved a setting, and after an unrelated one is saved", async () => {
  expect(await isStageAddDealOn(h.db, signal)).toBe(true);
  await updateSettings(h.db, { companyName: "Acme" }, signal);
  expect(await isStageAddDealOn(h.db, signal)).toBe(true);
});

it("cannot be turned off by someone who only manages pipelines", async () => {
  signInAs("regular", ["pipeline.manage"]);
  expect(await setStageAddDealEnabledAction({ enabled: false }, "csrf")).toEqual({
    ok: false,
    error: { id: ERROR_IDS.PERM_DENIED, denial: { kind: "flag", flag: "permissions.manage" } },
  });
  expect(await isStageAddDealOn(h.db, signal)).toBe(true);
});

it("is refused without a valid CSRF token", async () => {
  signInAs("admin");
  harness.csrfOk = false;
  expect(await setStageAddDealEnabledAction({ enabled: false }, "bad")).toEqual({
    ok: false,
    error: { id: ERROR_IDS.AUTH_CSRF },
  });
  expect(await isStageAddDealOn(h.db, signal)).toBe(true);
});

it("is turned off and on by an admin", async () => {
  signInAs("admin");
  expect(await setStageAddDealEnabledAction({ enabled: false }, "csrf")).toEqual({ ok: true });
  expect(await isStageAddDealOn(h.db, signal)).toBe(false);
  expect(await setStageAddDealEnabledAction({ enabled: true }, "csrf")).toEqual({ ok: true });
  expect(await isStageAddDealOn(h.db, signal)).toBe(true);
});
