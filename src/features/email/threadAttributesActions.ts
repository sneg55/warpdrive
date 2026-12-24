"use server";

import { z } from "zod";
import { MAIL_FOLLOW_UP_STATUS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import type { AuthUser } from "@/features/permissions/types";
import { createContext } from "@/server/trpc/context";
import { type ActionResult, clientErr, toClientResult } from "@/types/actionResult";
import { err, ok, type Result } from "@/types/result";
import { setFollowUpStatus, setThreadLabel } from "./threadAttributes";

const followUpStatusInput = z.object({
  threadId: z.string().uuid(),
  status: z.enum(MAIL_FOLLOW_UP_STATUS),
});

const threadLabelInput = z.object({
  threadId: z.string().uuid(),
  key: z.string().trim().min(1).max(120),
  applied: z.boolean(),
});

async function actor(csrfToken: string | null): Promise<Result<AuthUser, AppError>> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return err(new AppError(ERROR_IDS.AUTH_CSRF, "csrf check failed", {}));
  const ctx = await createContext();
  if (ctx.actor === null)
    return err(new AppError(ERROR_IDS.AUTH_LOGIN_REJECTED, "unauthenticated", {}));
  return ok(ctx.actor);
}

export async function setFollowUpStatusAction(
  csrfToken: string | null,
  rawInput: unknown,
): Promise<ActionResult<{ threadId: string }>> {
  const who = await actor(csrfToken);
  if (!who.ok) return clientErr(who.error);
  const parsed = followUpStatusInput.safeParse(rawInput);
  if (!parsed.success) {
    return clientErr(
      new AppError(ERROR_IDS.GMAIL_ATTR_INPUT_INVALID, "invalid follow-up status input", {
        issues: parsed.error.issues,
      }),
    );
  }
  return toClientResult(
    await setFollowUpStatus(
      db,
      { actor: who.value, threadId: parsed.data.threadId, status: parsed.data.status },
      SIG(),
    ),
  );
}

export async function setThreadLabelAction(
  csrfToken: string | null,
  rawInput: unknown,
): Promise<ActionResult<{ threadId: string }>> {
  const who = await actor(csrfToken);
  if (!who.ok) return clientErr(who.error);
  const parsed = threadLabelInput.safeParse(rawInput);
  if (!parsed.success) {
    return clientErr(
      new AppError(ERROR_IDS.GMAIL_ATTR_INPUT_INVALID, "invalid label input", {
        issues: parsed.error.issues,
      }),
    );
  }
  return toClientResult(await setThreadLabel(db, { actor: who.value, ...parsed.data }, SIG()));
}
