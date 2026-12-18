import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { apiTokens } from "@/db/schema";
import type { TestDb } from "@/test/db";

const testDbHolder: { db: TestDb | null } = { db: null };

vi.mock("@/db/client", () => ({
  get db() {
    if (testDbHolder.db === null) throw new Error("testDbHolder.db not initialized");
    return testDbHolder.db.db;
  },
}));

const guardCsrfMock = vi.hoisted(() =>
  vi.fn<() => Promise<{ ok: boolean }>>(() => Promise.resolve({ ok: true })),
);
vi.mock("@/features/identity/actions/shared", () => ({ guardCsrf: guardCsrfMock }));

interface TestActor {
  id: string;
  type: "admin" | "user";
  isActive: boolean;
  groupIds: Set<string>;
  managedUserIds: Set<string>;
  flags: Set<string>;
}

const ctxActor: { current: TestActor | null } = { current: null };
vi.mock("@/server/trpc/context", () => ({
  createContext: vi.fn(() => Promise.resolve({ actor: ctxActor.current })),
}));

import { PERMISSION_FLAGS } from "@/constants/permissionFlags";
import { seedUser } from "@/db/testing/factories";
import { makeTestDb } from "@/test/db";
import {
  adminCreateApiTokenAction,
  adminRevokeApiTokenAction,
  createApiTokenAction,
  revokeApiTokenAction,
} from "./actions";
import { authenticateApiToken } from "./auth";

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

async function signIn(
  db: TestDb["db"],
  overrides?: { isAdmin?: boolean; name?: string; flags?: string[] },
): Promise<TestActor> {
  const { flags, ...userOverrides } = overrides ?? {};
  const user = await seedUser(db, userOverrides);
  const actor: TestActor = {
    id: user.id,
    type: user.isAdmin === true ? "admin" : "user",
    isActive: true,
    groupIds: new Set(),
    managedUserIds: new Set(),
    flags: new Set(flags ?? []),
  };
  ctxActor.current = actor;
  return actor;
}

async function tokenCount(db: TestDb["db"]): Promise<number> {
  const rows = await db.select({ id: apiTokens.id }).from(apiTokens);
  return rows.length;
}

beforeEach(async () => {
  testDbHolder.db = await makeTestDb();
  ctxActor.current = null;
  guardCsrfMock.mockClear();
  guardCsrfMock.mockImplementation(() => Promise.resolve({ ok: true }));
});

afterEach(async () => {
  await testDbHolder.db?.close();
  testDbHolder.db = null;
});

describe("API token server actions", () => {
  test("a signed-in user creates a token for themselves that authenticates", async () => {
    const db = testDbHolder.db!.db;
    const actor = await signIn(db);
    const r = await createApiTokenAction({ name: "Contact form", scopes: ["read", "write"] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.name).toBe("Contact form");
    expect(r.value.scopes).toEqual(["read", "write"]);

    const auth = await authenticateApiToken(
      db,
      { xApiToken: r.value.token, authorization: null },
      SIG(),
    );
    expect(auth.ok).toBe(true);
    if (!auth.ok) return;
    expect(auth.value.userId).toBe(actor.id);
  });

  test("a name is required", async () => {
    const db = testDbHolder.db!.db;
    await signIn(db);
    const r = await createApiTokenAction({ name: "", scopes: ["read"] });
    expect(r).toEqual({ ok: false, error: { id: "E_API_008" } });
    expect(await tokenCount(db)).toBe(0);
  });

  test("scopes cannot be empty", async () => {
    const db = testDbHolder.db!.db;
    await signIn(db);
    const r = await createApiTokenAction({ name: "Empty scopes", scopes: [] });
    expect(r).toEqual({ ok: false, error: { id: "E_API_008" } });
  });

  test("a CSRF rejection prevents creation", async () => {
    const db = testDbHolder.db!.db;
    await signIn(db);
    guardCsrfMock.mockImplementationOnce(() => Promise.resolve({ ok: false }));
    const r = await createApiTokenAction({ name: "No csrf", scopes: ["read"] });
    expect(r).toEqual({ ok: false, error: { id: ERROR_IDS.AUTH_CSRF } });
    expect(await tokenCount(db)).toBe(0);
  });

  test("no session answers with the session error id", async () => {
    const r = await createApiTokenAction({ name: "Anonymous", scopes: ["read"] });
    expect(r).toEqual({ ok: false, error: { id: "E_AUTH_003" } });
  });

  test("a user revokes their own token", async () => {
    const db = testDbHolder.db!.db;
    await signIn(db);
    const created = await createApiTokenAction({ name: "Mine", scopes: ["read"] });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const revoked = await revokeApiTokenAction({ id: created.value.id });
    expect(revoked.ok).toBe(true);

    const [row] = await db
      .select()
      .from(apiTokens)
      .where(eq(apiTokens.tokenId, created.value.tokenId));
    expect(row?.revokedAt).not.toBeNull();
  });

  test("a user cannot revoke another user's token", async () => {
    const db = testDbHolder.db!.db;
    const stranger = await signIn(db, { name: "Stranger" });
    const strangerToken = await createApiTokenAction({ name: "Stranger's", scopes: ["read"] });
    expect(strangerToken.ok).toBe(true);
    if (!strangerToken.ok) return;

    await signIn(db);
    const r = await revokeApiTokenAction({ id: strangerToken.value.id });
    expect(r).toEqual({ ok: false, error: { id: "E_API_007" } });

    const [row] = await db.select().from(apiTokens).where(eq(apiTokens.userId, stranger.id));
    expect(row?.revokedAt).toBeNull();
  });

  test("an admin mints a token for any user", async () => {
    const db = testDbHolder.db!.db;
    const integrationUser = await seedUser(db, { name: "Website forms" });
    await signIn(db, { isAdmin: true });

    const r = await adminCreateApiTokenAction({
      userId: integrationUser.id,
      name: "Integration",
      scopes: ["write"],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;

    const auth = await authenticateApiToken(
      db,
      { xApiToken: r.value.token, authorization: null },
      SIG(),
    );
    expect(auth.ok).toBe(true);
    if (!auth.ok) return;
    expect(auth.value.userId).toBe(integrationUser.id);
    expect(auth.value.scopes).toEqual(["write"]);
  });

  test("a non-admin cannot mint a token for another user", async () => {
    const db = testDbHolder.db!.db;
    const other = await seedUser(db, { name: "Other" });
    await signIn(db);

    const r = await adminCreateApiTokenAction({
      userId: other.id,
      name: "Escalation",
      scopes: ["read"],
    });
    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "reason", reason: "admin_only" } },
    });
    expect(await tokenCount(db)).toBe(0);
  });

  test("a non-admin manager cannot mint a token for an admin", async () => {
    const db = testDbHolder.db!.db;
    const admin = await seedUser(db, { isAdmin: true, name: "Root admin" });
    await signIn(db, { flags: [PERMISSION_FLAGS.MANAGE] });

    const r = await adminCreateApiTokenAction({
      userId: admin.id,
      name: "Escalation",
      scopes: ["read", "write"],
    });
    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "reason", reason: "admin_only" } },
    });
    expect(await tokenCount(db)).toBe(0);
  });

  test("a non-admin manager cannot mint a token for a regular user", async () => {
    const db = testDbHolder.db!.db;
    const other = await seedUser(db, { name: "Other" });
    await signIn(db, { flags: [PERMISSION_FLAGS.MANAGE] });

    const r = await adminCreateApiTokenAction({
      userId: other.id,
      name: "Delegated mint",
      scopes: ["read"],
    });
    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "reason", reason: "admin_only" } },
    });
    expect(await tokenCount(db)).toBe(0);
  });

  test("a non-admin manager cannot revoke an admin's token", async () => {
    const db = testDbHolder.db!.db;
    const admin = await signIn(db, { isAdmin: true, name: "Root admin" });
    const adminToken = await createApiTokenAction({ name: "Admin's", scopes: ["read"] });
    expect(adminToken.ok).toBe(true);
    if (!adminToken.ok) return;

    await signIn(db, { name: "Manager", flags: [PERMISSION_FLAGS.MANAGE] });
    const r = await adminRevokeApiTokenAction({ id: adminToken.value.id });
    expect(r).toEqual({
      ok: false,
      error: { id: "E_PERM_001", denial: { kind: "reason", reason: "admin_only" } },
    });

    const [row] = await db.select().from(apiTokens).where(eq(apiTokens.userId, admin.id));
    expect(row?.revokedAt).toBeNull();
  });

  test("an admin can mint a token for another admin", async () => {
    const db = testDbHolder.db!.db;
    const peer = await seedUser(db, { isAdmin: true, name: "Peer admin" });
    await signIn(db, { isAdmin: true });

    const r = await adminCreateApiTokenAction({
      userId: peer.id,
      name: "Peer integration",
      scopes: ["read"],
    });
    expect(r.ok).toBe(true);
  });

  test("an admin cannot mint a token for a deactivated user", async () => {
    const db = testDbHolder.db!.db;
    const gone = await seedUser(db, { name: "Gone", isActive: false });
    await signIn(db, { isAdmin: true });

    const r = await adminCreateApiTokenAction({
      userId: gone.id,
      name: "Dead on arrival",
      scopes: ["read"],
    });
    expect(r).toEqual({ ok: false, error: { id: "E_API_009" } });
    expect(await tokenCount(db)).toBe(0);
  });

  test("an admin cannot mint a token for an unknown user id", async () => {
    const db = testDbHolder.db!.db;
    await signIn(db, { isAdmin: true });

    const r = await adminCreateApiTokenAction({
      userId: "00000000-0000-4000-8000-000000000000",
      name: "Ghost",
      scopes: ["read"],
    });
    expect(r).toEqual({ ok: false, error: { id: "E_API_009" } });
    expect(await tokenCount(db)).toBe(0);
  });

  test("an admin revokes any token and unknown ids answer E_API_007", async () => {
    const db = testDbHolder.db!.db;
    const other = await signIn(db, { name: "Other" });
    const otherToken = await createApiTokenAction({ name: "Other's", scopes: ["read"] });
    expect(otherToken.ok).toBe(true);
    if (!otherToken.ok) return;

    await signIn(db, { isAdmin: true });
    const revoked = await adminRevokeApiTokenAction({ id: otherToken.value.id });
    expect(revoked.ok).toBe(true);

    const [row] = await db.select().from(apiTokens).where(eq(apiTokens.userId, other.id));
    expect(row?.revokedAt).not.toBeNull();

    const unknown = await adminRevokeApiTokenAction({
      id: "00000000-0000-4000-8000-000000000000",
    });
    expect(unknown).toEqual({ ok: false, error: { id: "E_API_007" } });
  });
});
