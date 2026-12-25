import { eq } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { SCHEDULING_LIMITS } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { emailAccounts } from "@/db/schema";
import { escapeHtml } from "@/features/email/plainText";
import { type SystemMessage, sendGmail } from "@/features/email/sendSystem";
import type { HydratedActor } from "@/server/hydrateActor";
import type { EmailAccountRow } from "@/types/email";
import { err, type Result } from "@/types/result";
import { readCalendarConnection } from "./google/connect";

export type SendMail = (
  account: EmailAccountRow,
  message: SystemMessage,
  signal: AbortSignal,
) => Promise<Result<{ providerMessageId: string }, AppError>>;

function codeMessage(to: string, code: string, hostName: string): SystemMessage {
  const paragraphs = [
    `${code} is your code to book a meeting with ${hostName}. It works once and expires in ${SCHEDULING_LIMITS.emailCodeMinutes} minutes.`,
    "If you didn't try to book a meeting, you can ignore this email.",
  ];
  return {
    to: [to],
    subject: `${code} is your booking code`,
    bodyText: paragraphs.join("\n\n"),
    bodyHtml: paragraphs.map((text) => `<p>${escapeHtml(text)}</p>`).join(""),
  };
}

export async function mailFromHost(
  db: Db,
  a: { host: HydratedActor; to: string; code: string; send?: SendMail },
  signal: AbortSignal,
): Promise<Result<{ providerMessageId: string }, AppError>> {
  const connection = await readCalendarConnection(db, a.host.id, signal);
  if (connection.state !== "ready") {
    return err(new AppError(ERROR_IDS.SCHED_CALENDAR_NOT_CONNECTED, "calendar is not connected"));
  }
  const [mailbox] = await db
    .select({ emailAddress: emailAccounts.emailAddress })
    .from(emailAccounts)
    .where(eq(emailAccounts.id, connection.accountId));
  signal.throwIfAborted();
  if (mailbox === undefined) {
    return err(new AppError(ERROR_IDS.EMAIL_MAILBOX_NOT_FOUND, "the host's mailbox is gone"));
  }
  const account = { id: connection.accountId, userId: a.host.id, ...mailbox };
  const send = a.send ?? sendGmail;
  return send(account, codeMessage(a.to, a.code, a.host.name), signal);
}
