"use server";

import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { getPreferences, setPreferences } from "@/features/identity/preferencesRepo";
import { isUuidParam } from "@/lib/isUuidParam";
import { guardWrite } from "@/server/guardWrite";
import { createContext } from "@/server/trpc/context";
import { ok } from "@/types/result";
import { findBuiltinFilter } from "./builtin";
import {
  removeSavedFilter,
  saveFilter,
  toggleFavorite,
  updateSavedFilter,
} from "./savedFilterActions";
import type { SavedFilterPatch, SaveFilterArgs } from "./savedFilterInputs";

export type FilterActionResult<T = undefined> =
  | { ok: true; value: T }
  | { ok: false; error: { id: string } };

async function actorSession(
  csrfToken: string | null,
): Promise<
  | { ok: true; session: { userId: string; isAdmin: boolean; flags: Record<string, boolean> } }
  | { ok: false; error: { id: string } }
> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: "E_AUTH_CSRF" } };
  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };
  const flags: Record<string, boolean> = {};
  for (const f of actor.flags) flags[f] = true;
  return {
    ok: true,
    session: { userId: actor.id, isAdmin: actor.type === "admin", flags },
  };
}

const NOT_FOUND = { ok: false, error: { id: ERROR_IDS.DEAL_SAVED_FILTER_NOT_FOUND } } as const;

export async function createSavedFilterAction(
  input: SaveFilterArgs,
  csrfToken: string | null = null,
): Promise<FilterActionResult<{ id: string }>> {
  const a = await actorSession(csrfToken);
  if (!a.ok) return a;
  const r = await saveFilter(db, a.session, input, AbortSignal.timeout(10_000));
  if (!r.ok) return { ok: false, error: { id: r.error.id } };
  return { ok: true, value: { id: r.value.id } };
}

export async function updateSavedFilterAction(
  id: string,
  input: SavedFilterPatch,
  csrfToken: string | null = null,
): Promise<FilterActionResult> {
  const a = await actorSession(csrfToken);
  if (!a.ok) return a;
  if (!isUuidParam(id)) return NOT_FOUND;
  const r = await updateSavedFilter(db, a.session, id, input, AbortSignal.timeout(10_000));
  if (!r.ok) return { ok: false, error: { id: r.error.id } };
  return { ok: true, value: undefined };
}

export async function removeSavedFilterAction(
  id: string,
  csrfToken: string | null = null,
): Promise<FilterActionResult> {
  const a = await actorSession(csrfToken);
  if (!a.ok) return a;
  if (!isUuidParam(id)) return NOT_FOUND;
  const r = await removeSavedFilter(db, a.session, id, AbortSignal.timeout(10_000));
  if (!r.ok) return { ok: false, error: { id: r.error.id } };
  return { ok: true, value: undefined };
}

export async function toggleFavoriteAction(
  id: string,
  csrfToken: string | null = null,
): Promise<FilterActionResult> {
  const a = await actorSession(csrfToken);
  if (!a.ok) return a;
  if (!isUuidParam(id)) return NOT_FOUND;
  const r = await toggleFavorite(db, a.session, id, AbortSignal.timeout(10_000));
  if (!r.ok) return { ok: false, error: { id: r.error.id } };
  return { ok: true, value: undefined };
}

export async function toggleBuiltinFavoriteAction(
  id: string,
  csrfToken: string | null = null,
): Promise<FilterActionResult> {
  const a = await actorSession(csrfToken);
  if (!a.ok) return a;
  if (findBuiltinFilter(id) === undefined) return NOT_FOUND;
  const userId = a.session.userId;
  const r = await guardWrite("toggleBuiltinFavoriteAction", userId, async () => {
    const signal = AbortSignal.timeout(10_000);
    const prefs = await getPreferences(db, userId, signal);
    const starred = prefs.ui.favoriteBuiltinFilters ?? [];
    const next = starred.includes(id) ? starred.filter((s) => s !== id) : [...starred, id];
    await setPreferences(db, userId, { ui: { favoriteBuiltinFilters: next } }, signal);
    return ok(undefined);
  });
  if (!r.ok) return { ok: false, error: { id: r.error.id } };
  return { ok: true, value: undefined };
}
