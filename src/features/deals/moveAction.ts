"use server";

import { after } from "next/server";
import { ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { createContext } from "@/server/trpc/context";
import { type ClientError, clientErr } from "@/types/actionResult";
import { moveDeal } from "./dealActions";
import { notifyOnDealMove } from "./notifyHelpers";
import type { DealMoveInput } from "./schemas";

export type MoveResult =
  | { ok: true; deal: { id: string; updatedAt: string } }
  | { ok: false; error: ClientError };

export async function moveDealAction(
  input: DealMoveInput,
  csrfToken: string | null = null,
): Promise<MoveResult> {
  const csrfOk = await guardCsrf(csrfToken);
  if (!csrfOk.ok) return { ok: false, error: { id: ERROR_IDS.AUTH_CSRF } };

  const { actor } = await createContext();
  if (actor === null) return { ok: false, error: { id: ERROR_IDS.AUTH_SESSION_DEAD } };

  const result = await moveDeal(db, actor, input, SIG());
  if (!result.ok) return clientErr(result.error);

  const moved = result.value;
  after(async () => {
    try {
      await notifyOnDealMove(db, { deal: moved, actorId: actor.id, signal: SIG() });
    } catch (err: unknown) {
      console.warn("moveDealAction: notifyOnDealMove failed (deferred)", { err });
    }
  });

  return {
    ok: true,
    deal: { id: result.value.id, updatedAt: result.value.updatedAt.toISOString() },
  };
}
