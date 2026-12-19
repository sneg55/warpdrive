import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { buildAppContext } from "@/server/actorContext";
import { type HydratedActor, hydrateActor } from "@/server/hydrateActor";
import type { AppContext } from "@/server/trpc/context";
import { err, ok, type Result } from "@/types/result";
import { parseApiToken, verifyApiTokenSecret } from "./token";
import { findApiTokenByTokenId, touchApiTokenLastUsed } from "./tokensRepo";

export interface ApiTokenHeaders {
  xApiToken: string | null;
  authorization: string | null;
}

export interface AuthenticatedApiRequest {
  ctx: AppContext;
  tokenId: string;
  userId: string;
  actor: HydratedActor;
  scopes: string[];
}

function bearerToken(authorization: string | null): string | null {
  if (authorization === null) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
  return match?.[1] ?? null;
}

export function wireTokenFromHeaders(headers: ApiTokenHeaders): string | null {
  return headers.xApiToken ?? bearerToken(headers.authorization);
}

export async function authenticateApiToken(
  db: Db,
  headers: ApiTokenHeaders,
  signal: AbortSignal,
): Promise<Result<AuthenticatedApiRequest, AppError>> {
  signal.throwIfAborted();
  const raw = wireTokenFromHeaders(headers);
  if (raw === null) {
    return err(new AppError(ERROR_IDS.API_TOKEN_INVALID, "API token is required"));
  }
  const parsed = parseApiToken(raw);
  if (parsed === null) {
    return err(new AppError(ERROR_IDS.API_TOKEN_INVALID, "API token is malformed"));
  }
  const row = await findApiTokenByTokenId(db, parsed.tokenId, signal);
  signal.throwIfAborted();
  if (row === null) {
    return err(new AppError(ERROR_IDS.API_TOKEN_INVALID, "API token is unknown"));
  }
  if (verifyApiTokenSecret(parsed.secret, row.secretHash) !== true) {
    return err(new AppError(ERROR_IDS.API_TOKEN_INVALID, "API token secret does not match"));
  }
  if (row.revokedAt !== null) {
    return err(new AppError(ERROR_IDS.API_TOKEN_REVOKED, "API token is revoked"));
  }
  const actor = await hydrateActor(db, row.userId, signal);
  signal.throwIfAborted();
  if (actor === null) {
    return err(new AppError(ERROR_IDS.API_TOKEN_REVOKED, "API token subject is unavailable"));
  }
  await touchApiTokenLastUsed(db, row.tokenId, signal);
  signal.throwIfAborted();
  return ok({
    ctx: buildAppContext(db, actor, `api:${row.tokenId}`),
    tokenId: row.tokenId,
    userId: actor.id,
    actor,
    scopes: row.scopes,
  });
}
