"use server";

import { ERROR_IDS } from "@/constants/errorIds";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { createContext } from "@/server/trpc/context";
import type { ClientError } from "@/types/actionResult";
import { markAllRead, markRead } from "./feed";
import { setPreference } from "./preferences";
import { markReadInput, setPreferenceInput } from "./schemas";

type ActionResult<T = Record<string, never>> =
  | { ok: true; value: T }
  | { ok: false; error: ClientError };

export async function markReadAction(
  input: { id: string },
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor, db } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = markReadInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { id: ERROR_IDS.NOTIF_UNKNOWN_TYPE } };
  }

  await markRead(db, actor, parsed.data.id, SIG());
  return { ok: true, value: {} };
}

export async function markAllReadAction(csrfToken: string | null = null): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor, db } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  await markAllRead(db, actor, SIG());
  return { ok: true, value: {} };
}

export async function setPreferenceAction(
  input: { type: string; inApp: boolean; email: boolean },
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor, db } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = setPreferenceInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: { id: ERROR_IDS.NOTIF_UNKNOWN_TYPE } };
  }

  await setPreference(
    db,
    actor.id,
    parsed.data.type,
    { inApp: parsed.data.inApp, email: parsed.data.email },
    SIG(),
  );
  return { ok: true, value: {} };
}
