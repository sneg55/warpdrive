import { z } from "zod";
import { AppError, ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { causeOf } from "@/lib/causeOf";
import { err, ok, type Result } from "@/types/result";
import { mailFromHost, type SendMail } from "./emailCodeMail";
import { forgetEmailCode, newCode, storeCode } from "./emailCodeStore";
import { inviteeEmail } from "./inviteeRules";
import { isLinkClosed, linkClosed } from "./offered";
import { loadPublicLink } from "./publicLink";

const requestInput = z.object({ email: inviteeEmail });

const refused = (id: ErrorId, message: string) => err(new AppError(id, message));

async function problemSending(...mail: Parameters<typeof mailFromHost>): Promise<string | null> {
  const [, , signal] = mail;
  try {
    const sent = await mailFromHost(...mail);
    return sent.ok ? null : sent.error.id;
  } catch (error) {
    signal.throwIfAborted();
    return causeOf(error);
  }
}

export async function sendEmailCode(
  db: Db,
  deps: { now: () => Date; send?: SendMail },
  token: string,
  request: unknown,
  signal: AbortSignal,
): Promise<Result<Record<string, never>, AppError>> {
  const parsed = requestInput.safeParse(request);
  if (!parsed.success) return refused(ERROR_IDS.SCHED_INPUT_INVALID, "invalid code request");
  const found = await loadPublicLink(db, token, signal);
  if (!found.ok) return found;
  const { link, host } = found.value;
  if (!link.requiresEmailCode) {
    return refused(ERROR_IDS.SCHED_QUESTIONS_CHANGED, "this link needs no email code");
  }
  if (await isLinkClosed(db, link, signal)) return linkClosed();
  const { email } = parsed.data;
  const now = deps.now();
  const code = newCode();
  const stored = await storeCode(db, { linkId: link.id, email, code, now }, signal);
  if (!stored.ok) return stored;
  const problem = await problemSending(db, { host, to: email, code, send: deps.send }, signal);
  if (problem === null) return ok({});
  console.error("email code not sent", { problem, hostId: host.id });
  await forgetEmailCode(db, stored.value);
  return refused(ERROR_IDS.SCHED_CODE_NOT_SENT, "the email code could not be sent");
}
