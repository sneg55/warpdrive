"use server";

import { z } from "zod";
import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { toContactActor } from "@/features/contacts/actorAdapters";
import { guardCsrf } from "@/features/identity/actions/shared";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import { type Applied, applyEnrichment } from "./applyService";
import { type RunView, runEnrichment } from "./service";

const ENRICH_TIMEOUT_MS = 25_000;
const CLIENT_CONTEXT_KEYS = ["reasons", "earliestRetryIso"] as const;

type ActionResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: ClientError & { context?: Record<string, unknown> } };

function clientContext(
  context: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  if (context === undefined) return undefined;
  const picked = Object.fromEntries(
    CLIENT_CONTEXT_KEYS.filter((key) => key in context).map((key) => [key, context[key]]),
  );
  return Object.keys(picked).length === 0 ? undefined : picked;
}

function withClientContext(
  error: ClientError,
  context: Record<string, unknown> | undefined,
): ClientError & { context?: Record<string, unknown> } {
  const picked = clientContext(context);
  return picked === undefined ? error : { ...error, context: picked };
}

const enrichInput = z.object({
  entityType: z.enum(["person", "organization"]),
  entityId: z.string().uuid(),
  refresh: z.boolean().optional(),
});

const applyInput = z.object({
  runId: z.string().uuid(),
  expectedUpdatedAtIso: z.string().min(1),
  mappingsFingerprint: z.string(),
  selections: z
    .array(
      z.object({
        canonicalKey: z.string().min(1),
        value: z.union([z.string(), z.number()]),
        makePrimary: z.boolean().optional(),
      }),
    )
    .max(100),
});

export async function enrichRecordAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult<RunView>> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = enrichInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  const result = await runEnrichment(
    db,
    toContactActor(actor),
    parsed.data,
    new Date(),
    AbortSignal.timeout(ENRICH_TIMEOUT_MS),
  );
  return result.ok
    ? { ok: true, value: result.value }
    : { ok: false, error: withClientContext(clientErr(result.error).error, result.error.context) };
}

export async function applyEnrichmentAction(
  raw: unknown,
  csrfToken: string | null = null,
): Promise<ActionResult<Applied>> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = applyInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.ENRICH_INPUT_INVALID } };

  const result = await applyEnrichment(
    db,
    toContactActor(actor),
    parsed.data,
    new Date(),
    AbortSignal.timeout(ENRICH_TIMEOUT_MS),
  );
  return result.ok ? { ok: true, value: result.value } : clientErr(result.error);
}
