import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { apiTokens } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { parseApiToken } from "./token";
import {
  createApiToken,
  findApiTokenByTokenId,
  isActiveTokenSubject,
  listAllApiTokens,
  listApiTokensForUser,
  revokeApiToken,
  touchApiTokenLastUsed,
} from "./tokensRepo";

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

describe("api token storage", () => {
  test("create stores the hash, never the secret, and defaults to read and write scopes", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Contact form", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(created.value.token).toMatch(/^wd_[A-Z2-7]{12}_[A-Za-z0-9_-]{43}$/);

      const [row] = await db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.tokenId, created.value.tokenId));
      expect(row).toBeDefined();
      if (row === undefined) return;
      expect(row.secretHash).not.toContain(parseApiToken(created.value.token)?.secret ?? "");
      expect(row.secretHash.length).toBe(43);
      expect(row.scopes).toEqual(["read", "write"]);
      expect(row.name).toBe("Contact form");
      expect(row.userId).toBe(user.id);
      expect(row.createdBy).toBe(user.id);
      expect(row.revokedAt).toBeNull();
      expect(row.lastUsedAt).toBeNull();
    });
  });

  test("finds whether a user id is an active token subject", async () => {
    await withTestDb(async (db) => {
      const active = await seedUser(db, { name: "Active" });
      const deactivated = await seedUser(db, { name: "Gone", isActive: false });
      expect(await isActiveTokenSubject(db, active.id, SIG())).toBe(true);
      expect(await isActiveTokenSubject(db, deactivated.id, SIG())).toBe(false);
      expect(await isActiveTokenSubject(db, "00000000-0000-4000-8000-000000000000", SIG())).toBe(
        false,
      );
    });
  });

  test("create honors an explicit scope set", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Form writer", scopes: ["write"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      expect(created.value.row.scopes).toEqual(["write"]);
    });
  });

  test("find returns the row including revoked ones and misses unknown ids", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Lookup", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const live = await findApiTokenByTokenId(db, created.value.tokenId, SIG());
      expect(live?.tokenId).toBe(created.value.tokenId);

      expect(await findApiTokenByTokenId(db, "AAAAAAAAAAAA", SIG())).toBeNull();

      const revoked = await revokeApiToken(db, created.value.row.id, SIG());
      expect(revoked?.revokedAt).not.toBeNull();
      const afterRevoke = await findApiTokenByTokenId(db, created.value.tokenId, SIG());
      expect(afterRevoke?.revokedAt).not.toBeNull();

      const [kept] = await db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.id, created.value.row.id));
      expect(kept).toBeDefined();
    });
  });

  test("listing separates a user's tokens from all tokens", async () => {
    await withTestDb(async (db) => {
      const alice = await seedUser(db, { name: "Alice" });
      const bob = await seedUser(db, { name: "Bob" });
      await createApiToken(db, { userId: alice.id, name: "A1", createdBy: alice.id }, SIG());
      await createApiToken(db, { userId: alice.id, name: "A2", createdBy: alice.id }, SIG());
      await createApiToken(db, { userId: bob.id, name: "B1", createdBy: bob.id }, SIG());

      const forAlice = await listApiTokensForUser(db, alice.id, SIG());
      expect(forAlice.map((row) => row.name).sort()).toEqual(["A1", "A2"]);

      const all = await listAllApiTokens(db, SIG());
      expect(all.length).toBeGreaterThanOrEqual(3);
      expect(all.map((row) => row.name)).toContain("B1");
    });
  });

  test("last_used_at is set once and throttled within a minute", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Touch", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      await touchApiTokenLastUsed(db, created.value.tokenId, SIG());
      const [afterFirst] = await db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.id, created.value.row.id));
      expect(afterFirst?.lastUsedAt).not.toBeNull();

      await touchApiTokenLastUsed(db, created.value.tokenId, SIG());
      const [afterSecond] = await db
        .select()
        .from(apiTokens)
        .where(eq(apiTokens.id, created.value.row.id));
      expect(afterSecond?.lastUsedAt?.getTime()).toBe(afterFirst?.lastUsedAt?.getTime());
    });
  });
});
