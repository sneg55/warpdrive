"use server";

import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { requireAdmin } from "@/features/settings/adminGate";
import type { HydratedActor } from "@/server/hydrateActor";
import { createContext } from "@/server/trpc/context";
import { type ActionResult, type ClientError, clientErr } from "@/types/actionResult";
import {
  createApiToken,
  isActiveTokenSubject,
  revokeApiToken,
  revokeApiTokenForUser,
} from "./tokensRepo";

export interface ApiTokenView {
  id: string;
  token: string;
  tokenId: string;
  name: string;
  scopes: string[];
}

export type ApiTokenActionResult<T> = ActionResult<T>;

const createInput = z.object({
  name: z.string().trim().min(1).max(200),
  scopes: z.array(z.enum(["read", "write"])).min(1),
});
const createForUserInput = createInput.extend({ userId: z.string().uuid() });
const idInput = z.object({ id: z.string().uuid() });

type Gate = { ok: true; actor: HydratedActor } | { ok: false; error: ClientError };

async function gateActor(csrfToken: string | null): Promise<Gate> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };
  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };
  return { ok: true, actor };
}

function inputError(): { ok: false; error: ClientError } {
  return { ok: false, error: { id: ERROR_IDS.API_TOKEN_INPUT_INVALID } };
}

function view(
  rowId: string,
  token: string,
  tokenId: string,
  name: string,
  scopes: string[],
): ApiTokenView {
  return { id: rowId, token, tokenId, name, scopes };
}

export async function createApiTokenAction(
  input: z.input<typeof createInput>,
  csrfToken: string | null = null,
): Promise<ApiTokenActionResult<ApiTokenView>> {
  const g = await gateActor(csrfToken);
  if (!g.ok) return g;
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return inputError();
  const r = await createApiToken(
    db,
    {
      userId: g.actor.id,
      name: parsed.data.name,
      scopes: parsed.data.scopes,
      createdBy: g.actor.id,
    },
    SIG(),
  );
  if (!r.ok) return clientErr(r.error);
  return {
    ok: true,
    value: view(
      r.value.row.id,
      r.value.token,
      r.value.tokenId,
      parsed.data.name,
      parsed.data.scopes,
    ),
  };
}

export async function revokeApiTokenAction(
  input: z.input<typeof idInput>,
  csrfToken: string | null = null,
): Promise<ApiTokenActionResult<null>> {
  const g = await gateActor(csrfToken);
  if (!g.ok) return g;
  const parsed = idInput.safeParse(input);
  if (!parsed.success) return inputError();
  const row = await revokeApiTokenForUser(db, { id: parsed.data.id, userId: g.actor.id }, SIG());
  if (row === null) return { ok: false, error: { id: ERROR_IDS.API_TOKEN_NOT_FOUND } };
  return { ok: true, value: null };
}

export async function adminCreateApiTokenAction(
  input: z.input<typeof createForUserInput>,
  csrfToken: string | null = null,
): Promise<ApiTokenActionResult<ApiTokenView>> {
  const g = await gateActor(csrfToken);
  if (!g.ok) return g;
  const allowed = requireAdmin(g.actor);
  if (!allowed.ok) return clientErr(allowed.error);
  const parsed = createForUserInput.safeParse(input);
  if (!parsed.success) return inputError();
  const active = await isActiveTokenSubject(db, parsed.data.userId, SIG());
  if (!active) {
    return clientErr(
      new AppError(ERROR_IDS.API_TOKEN_TARGET_UNAVAILABLE, "target user is missing or inactive", {
        userId: parsed.data.userId,
      }),
    );
  }
  const r = await createApiToken(
    db,
    {
      userId: parsed.data.userId,
      name: parsed.data.name,
      scopes: parsed.data.scopes,
      createdBy: g.actor.id,
    },
    SIG(),
  );
  if (!r.ok) return clientErr(r.error);
  return {
    ok: true,
    value: view(
      r.value.row.id,
      r.value.token,
      r.value.tokenId,
      parsed.data.name,
      parsed.data.scopes,
    ),
  };
}

export async function adminRevokeApiTokenAction(
  input: z.input<typeof idInput>,
  csrfToken: string | null = null,
): Promise<ApiTokenActionResult<null>> {
  const g = await gateActor(csrfToken);
  if (!g.ok) return g;
  const allowed = requireAdmin(g.actor);
  if (!allowed.ok) return clientErr(allowed.error);
  const parsed = idInput.safeParse(input);
  if (!parsed.success) return inputError();
  const row = await revokeApiToken(db, parsed.data.id, SIG());
  if (row === null) return { ok: false, error: { id: ERROR_IDS.API_TOKEN_NOT_FOUND } };
  return { ok: true, value: null };
}
