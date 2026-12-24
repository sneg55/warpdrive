"use server";

import { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { LABEL_COLORS } from "@/constants/labelColors";
import { db } from "@/db/client";
import { guardCsrf } from "@/features/identity/actions/shared";
import { SIG } from "@/features/identity/actions/sig";
import type { AuthUser } from "@/features/permissions/types";
import { createContext } from "@/server/trpc/context";
import {
  type ActionResult,
  type ClientError,
  clientErr,
  toClientResult,
} from "@/types/actionResult";
import { err, ok, type Result } from "@/types/result";
import { MAIL_LABEL_NAME_MAX } from "./mailLabelLimits";
import { createMailLabel, deleteMailLabel, updateMailLabel } from "./mailLabelsRepo";

const createInput = z.object({
  name: z.string().trim().min(1).max(MAIL_LABEL_NAME_MAX),
  color: z.enum(LABEL_COLORS),
});
const updateInput = createInput.extend({ id: z.uuid() });
const deleteInput = z.object({ id: z.uuid() });

function invalidInput(error: z.ZodError): { ok: false; error: ClientError } {
  return clientErr(
    new AppError(ERROR_IDS.GMAIL_MAIL_LABEL_INPUT_INVALID, "invalid mail label input", {
      issues: error.issues,
    }),
  );
}

async function actor(csrfToken: string | null): Promise<Result<AuthUser, AppError>> {
  const csrf = await guardCsrf(csrfToken);
  if (!csrf.ok) return err(new AppError(ERROR_IDS.AUTH_CSRF, "csrf check failed", {}));
  const ctx = await createContext();
  if (ctx.actor === null)
    return err(new AppError(ERROR_IDS.AUTH_LOGIN_REJECTED, "unauthenticated", {}));
  return ok(ctx.actor);
}

export async function createMailLabelAction(
  csrfToken: string | null,
  rawInput: unknown,
): Promise<ActionResult<{ key: string; name: string }>> {
  const who = await actor(csrfToken);
  if (!who.ok) return clientErr(who.error);
  const parsed = createInput.safeParse(rawInput);
  if (!parsed.success) return invalidInput(parsed.error);
  const created = await createMailLabel(db, parsed.data, SIG());
  if (!created.ok) return clientErr(created.error);
  return ok({ key: created.value.key, name: created.value.name });
}

export async function updateMailLabelAction(
  csrfToken: string | null,
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const who = await actor(csrfToken);
  if (!who.ok) return clientErr(who.error);
  const parsed = updateInput.safeParse(rawInput);
  if (!parsed.success) return invalidInput(parsed.error);
  const updated = await updateMailLabel(db, parsed.data, SIG());
  return updated.ok ? ok({ id: updated.value.id }) : clientErr(updated.error);
}

export async function deleteMailLabelAction(
  csrfToken: string | null,
  rawInput: unknown,
): Promise<ActionResult<{ id: string }>> {
  const who = await actor(csrfToken);
  if (!who.ok) return clientErr(who.error);
  const parsed = deleteInput.safeParse(rawInput);
  if (!parsed.success) return invalidInput(parsed.error);
  return toClientResult(await deleteMailLabel(db, parsed.data.id, SIG()));
}
