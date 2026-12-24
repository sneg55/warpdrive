import { eq, isNull, sql } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { REFRESH_TOKEN_REUSE_GRACE_MS } from "@/constants/oauth";
import type { Db } from "@/db/client";
import { oauthAccessTokens, oauthClients, oauthRefreshTokens } from "@/db/schema/oauth";
import { withTestDb } from "@/db/testing";
import { sha256Base64Url } from "./pkce";
import {
  issueAccessToken,
  issueRefreshToken,
  revokeAllForClientUser,
  rotateRefreshToken,
  verifyAccessToken,
} from "./tokens";

const clientId = "token-test-client";
const userId = "00000000-0000-0000-0000-000000000001";

async function seedClient(db: Db): Promise<void> {
  await db.insert(oauthClients).values({
    id: clientId,
    name: "Token family test",
    redirectUris: ["https://client.example.com/callback"],
  });
}

async function ageRotationPastGrace(db: Db, token: string): Promise<void> {
  await db
    .update(oauthRefreshTokens)
    .set({ revokedAt: new Date(Date.now() - REFRESH_TOKEN_REUSE_GRACE_MS - 1_000) })
    .where(eq(oauthRefreshTokens.tokenHash, sha256Base64Url(token)));
}

test("reusing a rotated refresh token revokes its descendants and access tokens", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    await seedClient(db);

    const otherUserId = "00000000-0000-0000-0000-000000000002";
    const access = await issueAccessToken(db, { clientId, userId }, signal);
    const initial = await issueRefreshToken(db, { clientId, userId }, signal);
    const otherAccess = await issueAccessToken(db, { clientId, userId: otherUserId }, signal);
    const otherRefresh = await issueRefreshToken(db, { clientId, userId: otherUserId }, signal);
    const rotated = await rotateRefreshToken(db, initial, signal);
    expect(rotated.ok).toBe(true);
    if (!rotated.ok) return;
    await ageRotationPastGrace(db, initial);

    const reused = await rotateRefreshToken(db, initial, signal);
    expect(reused.ok).toBe(false);

    const descendant = await rotateRefreshToken(db, rotated.value.refreshToken, signal);
    expect(descendant.ok).toBe(false);

    const verified = await verifyAccessToken(db, access.token, signal);
    expect(verified.ok).toBe(false);

    const otherVerified = await verifyAccessToken(db, otherAccess.token, signal);
    expect(otherVerified.ok).toBe(true);

    const otherRotated = await rotateRefreshToken(db, otherRefresh, signal);
    expect(otherRotated.ok).toBe(true);
  });
});

test("reusing a rotated refresh token under another client id still revokes its descendants", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    await seedClient(db);
    const initial = await issueRefreshToken(db, { clientId, userId }, signal);
    const rotated = await rotateRefreshToken(db, initial, signal, clientId);
    if (!rotated.ok) throw rotated.error;
    await ageRotationPastGrace(db, initial);

    const reused = await rotateRefreshToken(db, initial, signal, "another-client");
    expect(reused.ok).toBe(false);

    const descendant = await rotateRefreshToken(db, rotated.value.refreshToken, signal, clientId);
    expect(descendant.ok).toBe(false);
  });
});

test("replaying a token whose own chain is already dead leaves a newer sign-in alone", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    await seedClient(db);
    const initial = await issueRefreshToken(db, { clientId, userId }, signal);
    await rotateRefreshToken(db, initial, signal, clientId);
    await revokeAllForClientUser(db, clientId, userId, signal);
    await ageRotationPastGrace(db, initial);

    const access = await issueAccessToken(db, { clientId, userId }, signal);
    const fresh = await issueRefreshToken(db, { clientId, userId }, signal);
    await rotateRefreshToken(db, initial, signal, clientId);

    expect((await verifyAccessToken(db, access.token, signal)).ok).toBe(true);
    expect((await rotateRefreshToken(db, fresh, signal, clientId)).ok).toBe(true);
  });
});

test("replaying the first token of a long chain revokes its live end", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    await seedClient(db);
    const initial = await issueRefreshToken(db, { clientId, userId }, signal);
    let last = initial;
    for (let i = 0; i < 3; i++) {
      const next = await rotateRefreshToken(db, last, signal, clientId);
      if (!next.ok) throw next.error;
      last = next.value.refreshToken;
    }
    await ageRotationPastGrace(db, initial);

    await rotateRefreshToken(db, initial, signal, clientId);
    expect((await rotateRefreshToken(db, last, signal, clientId)).ok).toBe(false);
  });
});

async function waitForBlockedQueries(db: Db, count: number): Promise<void> {
  await vi.waitFor(async () => {
    const { rows } = await db.execute(sql`
      SELECT count(*)::int AS blocked FROM pg_stat_activity
      WHERE datname = current_database() AND wait_event_type = 'Lock'`);
    expect(rows[0]?.blocked).toBe(count);
  });
}

test("a refresh still running when the revocation starts leaves no working token behind", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(10_000);
    await seedClient(db);
    const initial = await issueRefreshToken(db, { clientId, userId }, signal);
    const current = await rotateRefreshToken(db, initial, signal, clientId);
    if (!current.ok) throw current.error;
    const currentHash = sha256Base64Url(current.value.refreshToken);
    await ageRotationPastGrace(db, initial);

    let refresh: ReturnType<typeof rotateRefreshToken> | undefined;
    let replay: ReturnType<typeof rotateRefreshToken> | undefined;
    await db.transaction(async (holder) => {
      await holder
        .select()
        .from(oauthRefreshTokens)
        .where(eq(oauthRefreshTokens.tokenHash, currentHash))
        .for("update");
      refresh = rotateRefreshToken(db, current.value.refreshToken, signal, clientId);
      await waitForBlockedQueries(db, 1);
      replay = rotateRefreshToken(db, initial, signal, clientId);
      await waitForBlockedQueries(db, 2);
    });
    await Promise.all([refresh, replay]);

    const liveRefresh = await db
      .select({ hash: oauthRefreshTokens.tokenHash })
      .from(oauthRefreshTokens)
      .where(isNull(oauthRefreshTokens.revokedAt));
    const liveAccess = await db
      .select({ jti: oauthAccessTokens.jti })
      .from(oauthAccessTokens)
      .where(isNull(oauthAccessTokens.revokedAt));
    expect({ liveRefresh, liveAccess }).toEqual({ liveRefresh: [], liveAccess: [] });
  });
});

test("a refresh returns an access token that works", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    await seedClient(db);
    const initial = await issueRefreshToken(db, { clientId, userId }, signal);
    const rotated = await rotateRefreshToken(db, initial, signal, clientId);
    if (!rotated.ok) throw rotated.error;
    const verified = await verifyAccessToken(db, rotated.value.accessToken, signal);
    expect(verified.ok && verified.value.userId).toBe(userId);
  });
});

test("two parallel refreshes with one token keep the winner's tokens working", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    await seedClient(db);
    const access = await issueAccessToken(db, { clientId, userId }, signal);
    const initial = await issueRefreshToken(db, { clientId, userId }, signal);

    const results = await Promise.all([
      rotateRefreshToken(db, initial, signal, clientId),
      rotateRefreshToken(db, initial, signal, clientId),
    ]);
    const winners = results.filter((r) => r.ok);
    expect(winners).toHaveLength(1);
    const winner = winners[0];
    if (winner === undefined || !winner.ok) return;

    expect((await verifyAccessToken(db, access.token, signal)).ok).toBe(true);
    const next = await rotateRefreshToken(db, winner.value.refreshToken, signal, clientId);
    expect(next.ok).toBe(true);
  });
});

test("issued tokens verify and revoked tokens do not", async () => {
  await withTestDb(async (db) => {
    const signal = AbortSignal.timeout(5_000);
    await db.insert(oauthClients).values({
      id: clientId,
      name: "Token test",
      redirectUris: ["https://client.example.com/callback"],
    });

    const { token } = await issueAccessToken(db, { clientId, userId }, signal);
    const verified = await verifyAccessToken(db, token, signal);
    expect(verified.ok).toBe(true);
    if (verified.ok) expect(verified.value.userId).toBe(userId);

    const refreshToken = await issueRefreshToken(db, { clientId, userId }, signal);
    const rotated = await rotateRefreshToken(db, refreshToken, signal);
    expect(rotated.ok).toBe(true);
    if (rotated.ok) expect(rotated.value.clientId).toBe(clientId);

    const reused = await rotateRefreshToken(db, refreshToken, signal);
    expect(reused.ok).toBe(false);

    await revokeAllForClientUser(db, clientId, userId, signal);
    const revoked = await verifyAccessToken(db, token, signal);
    expect(revoked.ok).toBe(false);
  });
});
