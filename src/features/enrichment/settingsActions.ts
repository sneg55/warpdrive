"use server";

import { z } from "zod";
import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { reasonDenied } from "@/features/permissions/denial";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import { clearMapping, setCacheTtlDays, upsertMapping } from "./mappingsRepo";
import type { QuotaRemaining } from "./providers/types";
import { ENRICHMENT_PROVIDER_IDS } from "./providers/types";
import { clearProviderKey, setProviderEnabled, setProviderKey } from "./providersRepo";
import { testProvider } from "./testProvider";

const MAX_TTL_DAYS = 365;

type ActionResult = { ok: true } | { ok: false; error: ClientError };

export type TestProviderActionResult =
  | { ok: true; kind: string; quotaRemaining?: QuotaRemaining; notEntitled?: string[] }
  | { ok: false; error: ClientError };

const providerId = z.enum(ENRICHMENT_PROVIDER_IDS);
const entity = z.enum(["person", "organization"]);

async function guardAdmin() {
  const { actor } = await createContext();
  if (actor === null) return { ok: false as const, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };
  if (actor.type !== "admin") return clientErr(reasonDenied("admin_only"));
  return { ok: true as const };
}

async function guard(csrfToken: string | null) {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false as const, error: { id: ERROR_IDS.AUTH_CSRF } };
  return guardAdmin();
}

export async function setProviderKeyAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const g = await guard(csrfToken);
  if (!g.ok) return g;

  const parsed = z
    .object({ provider: providerId, apiKey: z.string().trim().min(8).max(512) })
    .safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  await setProviderKey(db, parsed.data.provider, parsed.data.apiKey, SIG());
  return { ok: true };
}

export async function clearProviderKeyAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const g = await guard(csrfToken);
  if (!g.ok) return g;

  const parsed = z.object({ provider: providerId }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  await clearProviderKey(db, parsed.data.provider, SIG());
  return { ok: true };
}

export async function setProviderEnabledAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const g = await guard(csrfToken);
  if (!g.ok) return g;

  const parsed = z.object({ provider: providerId, enabled: z.boolean() }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  const result = await setProviderEnabled(db, parsed.data.provider, parsed.data.enabled, SIG());
  return result.ok ? { ok: true } : clientErr(result.error);
}

export async function setMappingAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const g = await guard(csrfToken);
  if (!g.ok) return g;

  const parsed = z
    .object({
      entity,
      canonicalKey: z.string().min(1),
      target: z.discriminatedUnion("kind", [
        z.object({ kind: z.literal("builtin"), key: z.string().min(1) }),
        z.object({ kind: z.literal("custom"), fieldDefId: z.string().uuid() }),
      ]),
    })
    .safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  const result = await upsertMapping(
    db,
    parsed.data.entity,
    parsed.data.canonicalKey,
    parsed.data.target,
    SIG(),
  );
  return result.ok ? { ok: true } : clientErr(result.error);
}

export async function clearMappingAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const g = await guard(csrfToken);
  if (!g.ok) return g;

  const parsed = z.object({ entity, canonicalKey: z.string().min(1) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  await clearMapping(db, parsed.data.entity, parsed.data.canonicalKey, SIG());
  return { ok: true };
}

export async function setCacheTtlAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult> {
  const g = await guard(csrfToken);
  if (!g.ok) return g;

  const parsed = z.object({ days: z.number().int().min(0).max(MAX_TTL_DAYS) }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  await setCacheTtlDays(db, parsed.data.days, SIG());
  return { ok: true };
}

export async function testProviderAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<TestProviderActionResult> {
  const g = await guard(csrfToken);
  if (!g.ok) return g;

  const parsed = z.object({ provider: providerId }).safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  const result = await testProvider(db, parsed.data.provider, new Date(), SIG());
  if (!result.ok) return clientErr(result.error);
  const { kind, quotaRemaining, notEntitled } = result.value;
  return {
    ok: true,
    kind,
    ...(quotaRemaining === undefined ? {} : { quotaRemaining }),
    ...(notEntitled === undefined ? {} : { notEntitled }),
  };
}
