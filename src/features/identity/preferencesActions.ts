"use server";

import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import type { Appearance } from "@/features/theme/appearance";
import { createContext } from "@/server/trpc/context";
import type { ClientError } from "@/types/actionResult";
import { setPreferences, setSidebarSectionsPreference } from "./preferencesRepo";
import {
  appearanceSchema,
  boardViewSchema,
  COLUMN_VIEW_KEYS,
  type ColumnViewName,
  columnViewInputSchema,
  dailyActivityTargetSchema,
  dealHeaderBlocksSchema,
  dealSidebarSectionsSchema,
  leadsViewSchema,
  openDetailsAfterCreateSchema,
  type ProfilePrefs,
  profilePrefsSchema,
  scheduleFollowUpAfterWonSchema,
  type UiFlagKey,
  uiFlagInputSchema,
} from "./preferencesSchema";

export type PrefActionResult = { ok: true } | { ok: false; error: ClientError };

async function actorId(
  csrfToken: string | null,
): Promise<{ ok: true; id: string } | { ok: false; error: ClientError }> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };
  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };
  return { ok: true, id: actor.id };
}

export async function updateProfilePreferencesAction(
  input: ProfilePrefs,
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const parsed = profilePrefsSchema.parse(input);
  await setPreferences(db, a.id, parsed, SIG());
  return { ok: true };
}

export async function setDealHeaderBlocksAction(
  input: { blocks: string[] },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const blocks = dealHeaderBlocksSchema.parse(input.blocks);
  await setPreferences(db, a.id, { ui: { dealHeaderBlocks: blocks } }, SIG());
  return { ok: true };
}

export async function setSidebarSectionsAction(
  input: { sections: unknown[] },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const sections = dealSidebarSectionsSchema.parse(input.sections);
  await setSidebarSectionsPreference(db, a.id, sections, SIG());
  return { ok: true };
}

export async function setLeadsViewAction(
  input: { columns: string[]; sort: { field: string; dir: "asc" | "desc" } },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const leadsView = leadsViewSchema.parse(input);
  await setPreferences(db, a.id, { ui: { leadsView } }, SIG());
  return { ok: true };
}

export async function setBoardViewAction(
  input: unknown,
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const boardView = boardViewSchema.parse(input);
  await setPreferences(db, a.id, { ui: { boardView } }, SIG());
  return { ok: true };
}

export async function setColumnViewAction(
  input: { view: ColumnViewName; columns: string[] },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const parsed = columnViewInputSchema.parse(input);
  const uiKey = COLUMN_VIEW_KEYS[parsed.view];
  await setPreferences(db, a.id, { ui: { [uiKey]: parsed.columns } }, SIG());
  return { ok: true };
}

export async function setAppearanceAction(
  input: { appearance: Appearance },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const appearance = appearanceSchema.parse(input.appearance);
  await setPreferences(db, a.id, { ui: { appearance } }, SIG());
  return { ok: true };
}

export async function setScheduleFollowUpAfterWonAction(
  input: { enabled: boolean },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const enabled = scheduleFollowUpAfterWonSchema.parse(input.enabled);
  await setPreferences(db, a.id, { ui: { scheduleFollowUpAfterWon: enabled } }, SIG());
  return { ok: true };
}

export async function setDailyActivityTargetAction(
  input: { target: number },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const target = dailyActivityTargetSchema.parse(input.target);
  await setPreferences(db, a.id, { ui: { dailyActivityTarget: target } }, SIG());
  return { ok: true };
}

export async function setUiFlagAction(
  input: { key: UiFlagKey; value: boolean },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const { key, value } = uiFlagInputSchema.parse(input);
  await setPreferences(db, a.id, { ui: { [key]: value } }, SIG());
  return { ok: true };
}

export async function setOpenDetailsAfterCreateAction(
  input: { leadDeal: boolean; person: boolean; org: boolean },
  csrfToken: string | null = null,
): Promise<PrefActionResult> {
  const a = await actorId(csrfToken);
  if (!a.ok) return a;
  const openDetailsAfterCreate = openDetailsAfterCreateSchema.parse(input);
  await setPreferences(db, a.id, { ui: { openDetailsAfterCreate } }, SIG());
  return { ok: true };
}
