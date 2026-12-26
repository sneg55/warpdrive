import { afterEach, beforeEach, expect, it, vi } from "vitest";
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
import { SETUP_STEPS } from "@/constants/setup";
import { settings } from "@/db/schema";
import { makeTestDb } from "@/test/db";
import { hideSetupAction, markSetupStepAction } from "./actions";
import { actorOf, signal } from "./setup.testHelpers";
import { loadSetup, openSetupFor } from "./setupState";

const ann = actorOf(crypto.randomUUID(), "admin");
const ben = actorOf(crypto.randomUUID(), "admin");
let h: TestDb;

beforeEach(async () => {
  h = await makeTestDb();
  harness.db = h;
  harness.actor = ann;
  harness.csrfOk = true;
});
afterEach(async () => {
  await h.close();
});

const mark = (step: (typeof SETUP_STEPS)[number], done = true) =>
  markSetupStepAction({ step, done }, "csrf");

async function expectUntouched(): Promise<void> {
  expect(await loadSetup(h.db, signal)).toMatchObject({ done: 0, hidden: false, finished: false });
}

it("refuses a regular user, even one who manages permissions and may import", async () => {
  harness.actor = actorOf(ann.id, "regular", new Set(["permissions.manage", "data.import"]));
  const refusal = {
    ok: false,
    error: { id: ERROR_IDS.PERM_DENIED, denial: { kind: "reason", reason: "admin_only" } },
  };
  expect(await mark("currency")).toEqual(refusal);
  expect(await hideSetupAction("csrf")).toEqual(refusal);
  await expectUntouched();
});

it("refuses a request without a session or with a wrong token", async () => {
  harness.actor = null;
  expect(await mark("currency")).toEqual({ ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } });
  harness.actor = ann;
  harness.csrfOk = false;
  expect(await mark("currency")).toEqual({ ok: false, error: { id: ERROR_IDS.AUTH_CSRF } });
  expect(await hideSetupAction("wrong")).toEqual({ ok: false, error: { id: ERROR_IDS.AUTH_CSRF } });
  await expectUntouched();
});

it("does not let the mailbox step be marked by hand", async () => {
  expect(await markSetupStepAction({ step: "mailbox" as "currency", done: true }, "csrf")).toEqual({
    ok: false,
    error: { id: ERROR_IDS.SETUP_INPUT_INVALID },
  });
  await expectUntouched();
});

it("shares marked steps between admins, and either can take one back", async () => {
  expect(await mark("currency")).toEqual({ ok: true });
  expect(await mark("stages")).toEqual({ ok: true });
  expect(await openSetupFor(h.db, ben, signal)).toMatchObject({
    steps: { currency: "marked", stages: "marked" },
    done: 2,
  });
  harness.actor = ben;
  expect(await mark("currency", false)).toEqual({ ok: true });
  expect(await openSetupFor(h.db, ann, signal)).toMatchObject({
    steps: { currency: "open", stages: "marked" },
    done: 1,
  });
});

it("keeps every mark when admins save at the same moment, and finishes on the last one", async () => {
  const results = await Promise.all(SETUP_STEPS.map((step) => mark(step)));
  expect(results).toEqual(SETUP_STEPS.map(() => ({ ok: true })));
  const [row] = await h.db.select().from(settings);
  expect(row?.setupMarkedSteps).toEqual({ currency: true, stages: true, team: true, data: true });
  expect(row?.setupFinishedAt).toBeInstanceOf(Date);
});

it("does not reopen a finished setup when a mark is taken back", async () => {
  for (const step of SETUP_STEPS) await mark(step);
  await mark("currency", false);
  expect(await openSetupFor(h.db, ben, signal)).toBeNull();
  expect(await loadSetup(h.db, signal)).toMatchObject({ finished: true, done: 3 });
});

it("hides setup for the other admins too, and keeps their marks", async () => {
  await mark("stages");
  expect(await hideSetupAction("csrf")).toEqual({ ok: true });
  expect(await openSetupFor(h.db, ben, signal)).toBeNull();
  expect(await loadSetup(h.db, signal)).toMatchObject({ hidden: true, done: 1 });
});
