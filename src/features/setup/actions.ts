"use server";

import { z } from "zod";
import { ERROR_IDS } from "@/constants/errorIds";
import { SETUP_STEPS } from "@/constants/setup";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { requireAdmin } from "@/features/settings/adminGate";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import { hideSetup, markSetupStep } from "./setupWrites";

export type SetupActionResult = { ok: true } | { ok: false; error: ClientError };

const markStepSchema = z.object({ step: z.enum(SETUP_STEPS), done: z.boolean() });

async function gate(csrfToken: string | null): Promise<SetupActionResult> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };
  const { actor } = await createContext();
  const allowed = requireAdmin(actor);
  return allowed.ok ? { ok: true } : clientErr(allowed.error);
}

export async function markSetupStepAction(
  input: z.input<typeof markStepSchema>,
  csrfToken: string | null = null,
): Promise<SetupActionResult> {
  const allowed = await gate(csrfToken);
  if (!allowed.ok) return allowed;
  const parsed = markStepSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.SETUP_INPUT_INVALID } };
  await markSetupStep(db, parsed.data.step, parsed.data.done, SIG());
  return { ok: true };
}

export async function hideSetupAction(csrfToken: string | null = null): Promise<SetupActionResult> {
  const allowed = await gate(csrfToken);
  if (!allowed.ok) return allowed;
  await hideSetup(db, SIG());
  return { ok: true };
}
