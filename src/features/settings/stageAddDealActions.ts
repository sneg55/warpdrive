"use server";

import { z } from "zod";
import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import { requireManage } from "./adminGate";
import { updateSettings } from "./settingsRepo";

const enabledSchema = z.object({ enabled: z.boolean() });

export async function setStageAddDealEnabledAction(
  input: z.input<typeof enabledSchema>,
  csrfToken: string | null = null,
): Promise<{ ok: true } | { ok: false; error: ClientError }> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };
  const { actor } = await createContext();
  const allowed = requireManage(actor);
  if (!allowed.ok) return clientErr(allowed.error);
  const { enabled } = enabledSchema.parse(input);
  await updateSettings(db, { stageAddDealEnabled: enabled }, SIG());
  return { ok: true };
}
