"use server";

import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import { createContext } from "@/server/trpc/context";
import { type ActionResult, clientErr, toClientResult } from "@/types/actionResult";
import { applyThreadLink } from "./linkThread";

const linkInput = z.object({
  threadId: z.string().uuid(),
  personId: z.string().uuid().nullable().optional(),
  dealId: z.string().uuid().nullable().optional(),
});

export async function linkThread(
  csrfToken: string | null,
  rawInput: unknown,
): Promise<ActionResult<{ threadId: string }>> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return clientErr(new AppError(ERROR_IDS.AUTH_CSRF, "csrf check failed", {}));
  const ctx = await createContext();
  if (ctx.actor === null)
    return clientErr(new AppError(ERROR_IDS.AUTH_LOGIN_REJECTED, "unauthenticated", {}));

  const parsed = linkInput.safeParse(rawInput);
  if (!parsed.success) {
    return clientErr(
      new AppError(ERROR_IDS.GMAIL_AUTHORING_INPUT_INVALID, "invalid link input", {
        issues: parsed.error.issues,
      }),
    );
  }

  return toClientResult(
    await applyThreadLink(
      db,
      {
        actor: ctx.actor,
        threadId: parsed.data.threadId,
        personId: parsed.data.personId,
        dealId: parsed.data.dealId,
      },
      SIG(),
    ),
  );
}
