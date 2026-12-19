import { eq } from "drizzle-orm";
import { describe, expect, test } from "vitest";
import { ERROR_IDS } from "@/constants/errorIds";
import { apiTokens } from "@/db/schema";
import { withTestDb } from "@/db/testing";
import { seedUser } from "@/db/testing/factories";
import { authenticateApiToken } from "./auth";
import { generateApiToken } from "./token";
import { createApiToken } from "./tokensRepo";

const SIG = (): AbortSignal => AbortSignal.timeout(10_000);

function bearer(token: string): { xApiToken: string | null; authorization: string | null } {
  return { xApiToken: null, authorization: `Bearer ${token}` };
}

describe("API token authentication", () => {
  test("a missing token is rejected with E_API_001", async () => {
    await withTestDb(async (db) => {
      const result = await authenticateApiToken(
        db,
        { xApiToken: null, authorization: null },
        SIG(),
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.id).toBe(ERROR_IDS.API_TOKEN_INVALID);
    });
  });

  test("a malformed wire string is rejected with E_API_001", async () => {
    await withTestDb(async (db) => {
      const result = await authenticateApiToken(
        db,
        { xApiToken: "wd_nonsense", authorization: null },
        SIG(),
      );
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.id).toBe(ERROR_IDS.API_TOKEN_INVALID);
    });
  });

  test("a well-formed token that was never saved is rejected as unknown", async () => {
    await withTestDb(async (db) => {
      const result = await authenticateApiToken(db, bearer(generateApiToken().token), SIG());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.id).toBe(ERROR_IDS.API_TOKEN_INVALID);
      expect(result.error.message).toBe("API token is unknown");
    });
  });

  test("a wrong secret is rejected with E_API_001", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Tampered", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const forged = `wd_${created.value.tokenId}_${"a".repeat(43)}`;
      const result = await authenticateApiToken(db, bearer(forged), SIG());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.id).toBe(ERROR_IDS.API_TOKEN_INVALID);
    });
  });

  test("a revoked token is rejected with E_API_002", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Revoked", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      await db
        .update(apiTokens)
        .set({ revokedAt: new Date() })
        .where(eq(apiTokens.id, created.value.row.id));

      const result = await authenticateApiToken(db, bearer(created.value.token), SIG());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.id).toBe(ERROR_IDS.API_TOKEN_REVOKED);
    });
  });

  test("a token whose user is disabled is rejected with E_API_002", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db, { isActive: false });
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Disabled", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;
      const result = await authenticateApiToken(db, bearer(created.value.token), SIG());
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.id).toBe(ERROR_IDS.API_TOKEN_REVOKED);
    });
  });

  test("a valid token resolves to the bound user's context with an api session id", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Happy", createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const result = await authenticateApiToken(
        db,
        { xApiToken: created.value.token, authorization: null },
        SIG(),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.ctx.actor?.id).toBe(user.id);
      expect(result.value.ctx.db).toBe(db);
      expect(result.value.ctx.session?.sessionId).toBe(`api:${created.value.tokenId}`);
      expect(result.value.userId).toBe(user.id);
      expect(result.value.scopes).toEqual(["read", "write"]);

      const [row] = await db.select().from(apiTokens).where(eq(apiTokens.id, created.value.row.id));
      expect(row?.lastUsedAt).not.toBeNull();
    });
  });

  test("the bearer form is accepted and carries an explicit scope set", async () => {
    await withTestDb(async (db) => {
      const user = await seedUser(db);
      const created = await createApiToken(
        db,
        { userId: user.id, name: "Scoped", scopes: ["write"], createdBy: user.id },
        SIG(),
      );
      expect(created.ok).toBe(true);
      if (!created.ok) return;

      const result = await authenticateApiToken(db, bearer(created.value.token), SIG());
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.scopes).toEqual(["write"]);
      expect(result.value.ctx.session?.userId).toBe(user.id);
    });
  });
});
