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

import { sql } from "drizzle-orm";
import { ERROR_IDS } from "@/constants/errorIds";
import { seedUser } from "@/db/testing/factories";
import { getPreferences } from "@/features/identity/preferencesRepo";
import { makeTestDb } from "@/test/db";
import {
  removeSavedFilterAction,
  toggleBuiltinFavoriteAction,
  toggleFavoriteAction,
  updateSavedFilterAction,
} from "./serverActions";

const BUILTIN = "builtin:deal:my-open";
const NOT_FOUND = { ok: false, error: { id: ERROR_IDS.DEAL_SAVED_FILTER_NOT_FOUND } };

describe("saved filter actions given a built-in id", () => {
  let userId = "";
  beforeEach(async () => {
    testDbHolder.db = await makeTestDb();
    const admin = await seedUser(testDbHolder.db.db, { isAdmin: true });
    userId = admin.id;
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

  it("update returns a not-found Result instead of throwing", async () => {
    expect(await updateSavedFilterAction(BUILTIN, { name: "Renamed" })).toEqual(NOT_FOUND);
  });

  it("remove returns a not-found Result instead of throwing", async () => {
    expect(await removeSavedFilterAction(BUILTIN)).toEqual(NOT_FOUND);
  });

  it("toggle favorite returns a not-found Result instead of throwing", async () => {
    expect(await toggleFavoriteAction(BUILTIN)).toEqual(NOT_FOUND);
  });

  it("starring a built-in stores its id in preferences and a second call unstars it", async () => {
    const db = testDbHolder.db!.db;
    const signal = new AbortController().signal;
    expect(await toggleBuiltinFavoriteAction(BUILTIN)).toEqual({ ok: true, value: undefined });
    expect((await getPreferences(db, userId, signal)).ui.favoriteBuiltinFilters).toEqual([BUILTIN]);
    await toggleBuiltinFavoriteAction(BUILTIN);
    expect((await getPreferences(db, userId, signal)).ui.favoriteBuiltinFilters).toEqual([]);
  });

  it("starring a built-in returns a failed Result when the preference write fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await testDbHolder.db!.db.execute(
      sql.raw("ALTER TABLE user_preferences ADD CONSTRAINT probe_reject CHECK (false) NOT VALID"),
    );
    expect(await toggleBuiltinFavoriteAction(BUILTIN)).toEqual({
      ok: false,
      error: { id: ERROR_IDS.DB_WRITE_FAILED },
    });
  });

  it("starring an unknown built-in id fails", async () => {
    expect(await toggleBuiltinFavoriteAction("builtin:deal:nope")).toEqual(NOT_FOUND);
  });
});
