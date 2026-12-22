import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type ApiTokenRow, apiTokens, users } from "@/db/schema";
import { err, ok, type Result } from "@/types/result";
import { generateApiToken } from "./token";

export const DEFAULT_API_TOKEN_SCOPES = ["read", "write"];
const LAST_USED_THROTTLE = sql`now() - interval '1 minute'`;

export interface CreateApiTokenInput {
  userId: string;
  name: string;
  scopes?: string[];
  createdBy: string;
}

export interface CreatedApiToken {
  token: string;
  tokenId: string;
  row: ApiTokenRow;
}

export async function createApiToken(
  db: Db,
  input: CreateApiTokenInput,
  signal: AbortSignal,
): Promise<Result<CreatedApiToken, AppError>> {
  const generated = generateApiToken();
  try {
    signal.throwIfAborted();
    return await db.transaction(async (tx) => {
      signal.throwIfAborted();
      const [row] = await tx
        .insert(apiTokens)
        .values({
          tokenId: generated.tokenId,
          secretHash: generated.secretHash,
          userId: input.userId,
          name: input.name,
          scopes: input.scopes ?? DEFAULT_API_TOKEN_SCOPES,
          createdBy: input.createdBy,
        })
        .returning();
      signal.throwIfAborted();
      if (row === undefined) {
        return err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "api token insert returned no rows"));
      }
      return ok({ token: generated.token, tokenId: generated.tokenId, row });
    });
  } catch (e) {
    if (!signal.aborted || e !== signal.reason) throw e;
    return err(
      new AppError(ERROR_IDS.API_REQUEST_TIMEOUT, "api token was not created: request timed out"),
    );
  }
}

export async function isActiveTokenSubject(
  db: Db,
  userId: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.isActive, true)))
    .limit(1);
  signal.throwIfAborted();
  return row !== undefined;
}

export async function findApiTokenByTokenId(
  db: Db,
  tokenId: string,
  signal: AbortSignal,
): Promise<ApiTokenRow | null> {
  signal.throwIfAborted();
  const [row] = await db.select().from(apiTokens).where(eq(apiTokens.tokenId, tokenId));
  signal.throwIfAborted();
  return row ?? null;
}

export async function listApiTokensForUser(
  db: Db,
  userId: string,
  signal: AbortSignal,
): Promise<ApiTokenRow[]> {
  signal.throwIfAborted();
  const rows = await db
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));
  signal.throwIfAborted();
  return rows;
}

export async function listAllApiTokens(db: Db, signal: AbortSignal): Promise<ApiTokenRow[]> {
  signal.throwIfAborted();
  const rows = await db.select().from(apiTokens).orderBy(desc(apiTokens.createdAt));
  signal.throwIfAborted();
  return rows;
}

export async function revokeApiToken(
  db: Db,
  id: string,
  signal: AbortSignal,
): Promise<ApiTokenRow | null> {
  signal.throwIfAborted();
  const [row] = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiTokens.id, id), isNull(apiTokens.revokedAt)))
    .returning();
  return row ?? null;
}

export async function revokeApiTokenForUser(
  db: Db,
  args: { id: string; userId: string },
  signal: AbortSignal,
): Promise<ApiTokenRow | null> {
  signal.throwIfAborted();
  const [row] = await db
    .update(apiTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(apiTokens.id, args.id),
        eq(apiTokens.userId, args.userId),
        isNull(apiTokens.revokedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function touchApiTokenLastUsed(
  db: Db,
  tokenId: string,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  await db
    .update(apiTokens)
    .set({ lastUsedAt: sql`now()` })
    .where(
      and(
        eq(apiTokens.tokenId, tokenId),
        sql`(${apiTokens.lastUsedAt} is null or ${apiTokens.lastUsedAt} < ${LAST_USED_THROTTLE})`,
      ),
    );
  signal.throwIfAborted();
}
