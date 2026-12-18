"use server";

import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import type { BulkRowResult } from "./bulkActions";
import { bulkUpdateStage } from "./bulkActions";
import { type BulkStageInput, bulkStageInput } from "./schemas";

export type BulkStageResult =
  | { ok: true; rows: BulkRowResult[] }
  | { ok: false; error: ClientError };

export async function bulkStageAction(
  input: BulkStageInput,
  csrfToken: string | null = null,
): Promise<BulkStageResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = bulkStageInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.DEAL_BULK_INPUT_INVALID } };

  const result = await bulkUpdateStage(db, actor, parsed.data, SIG());
  if (!result.ok) return clientErr(result.error);

  return { ok: true, rows: result.value };
}
