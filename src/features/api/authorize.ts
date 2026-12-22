import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { HydratedActor } from "@/server/hydrateActor";
import { err, ok, type Result } from "@/types/result";
import { authenticateApiToken } from "./auth";
import { type ApiScope, scopeDenied } from "./http";
import { headersOf } from "./request";

export async function authorizeApiRequest(
  db: Db,
  request: Request,
  scope: ApiScope,
  signal: AbortSignal,
): Promise<Result<HydratedActor, AppError>> {
  const auth = await authenticateApiToken(db, headersOf(request), signal);
  if (!auth.ok) return auth;
  const denied = scopeDenied(auth.value.scopes, scope);
  if (denied !== null) return err(denied);
  return ok(auth.value.actor);
}
