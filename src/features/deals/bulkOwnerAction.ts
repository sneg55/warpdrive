"use server";

import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import { type BulkOwnerRow, bulkChangeOwner } from "./bulkChangeOwner";
import { type BulkOwnerInput, bulkOwnerInput } from "./schemas";

export type BulkOwnerResult =
  | { ok: true; rows: BulkOwnerRow[] }
  | { ok: false; error: ClientError };

export async function bulkOwnerAction(
  input: BulkOwnerInput,
  csrfToken: string | null = null,
): Promise<BulkOwnerResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const parsed = bulkOwnerInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: { id: ERROR_IDS.DEAL_BULK_INPUT_INVALID } };

  const result = await bulkChangeOwner(db, actor, parsed.data, SIG());
  if (!result.ok) return clientErr(result.error);

  return { ok: true, rows: result.value };
}
