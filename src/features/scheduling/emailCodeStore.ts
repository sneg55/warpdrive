import { createHmac, randomInt } from "node:crypto";
import { and, count, desc, eq, gt, isNull, lt, lte, sql } from "drizzle-orm";
import { env } from "@/config/env";
import { AppError, ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import { EMAIL_CODE_DIGITS, SCHEDULING_LIMITS as LIMITS } from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { schedulingEmailCodes } from "@/db/schema";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";

const MS_PER_MINUTE = 60_000;
const HOUR_MS = 60 * MS_PER_MINUTE;
const LIFETIME_MS = LIMITS.emailCodeMinutes * MS_PER_MINUTE;
const GMAIL_DOMAINS = ["gmail.com", "googlemail.com"];

const refused = (id: ErrorId, message: string) => err(new AppError(id, message));

export const codeRequired = () => refused(ERROR_IDS.SCHED_CODE_REQUIRED, "an email code is needed");
export const codeWrong = () => refused(ERROR_IDS.SCHED_CODE_WRONG, "the email code is not valid");

interface CodeOwner {
  linkId: string;
  email: string;
}

function mailboxOf(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  const [untagged = ""] = local.split("+");
  if (!GMAIL_DOMAINS.includes(domain)) return `${untagged}@${domain}`;
  return `${untagged.replaceAll(".", "")}@gmail.com`;
}

function hashOf({ linkId, email }: CodeOwner, code: string): string {
  const said = JSON.stringify([linkId, email, code]);
  return createHmac("sha256", env.TOKEN_ENCRYPTION_KEY).update(said).digest("hex");
}

export function newCode(): string {
  return String(randomInt(10 ** EMAIL_CODE_DIGITS)).padStart(EMAIL_CODE_DIGITS, "0");
}

export async function storeCode(
  db: Db,
  a: CodeOwner & { code: string; now: Date },
  signal: AbortSignal,
): Promise<Result<string, AppError>> {
  const mailbox = mailboxOf(a.email);
  const hourAgo = new Date(a.now.getTime() - HOUR_MS);
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext('scheduling.email_code'), hashtext(${mailbox}))`,
    );
    signal.throwIfAborted();
    await tx.delete(schedulingEmailCodes).where(lte(schedulingEmailCodes.createdAt, hourAgo));
    const [sent] = await tx
      .select({ codes: count() })
      .from(schedulingEmailCodes)
      .where(eq(schedulingEmailCodes.mailbox, mailbox));
    signal.throwIfAborted();
    if ((sent?.codes ?? 0) >= LIMITS.emailCodesPerHourPerMailbox) {
      return refused(ERROR_IDS.SCHED_TOO_MANY_CODES, "too many codes for this mailbox");
    }
    const [row] = await tx
      .insert(schedulingEmailCodes)
      .values({
        linkId: a.linkId,
        email: a.email,
        mailbox,
        codeHash: hashOf(a, a.code),
        createdAt: a.now,
        expiresAt: new Date(a.now.getTime() + LIFETIME_MS),
      })
      .returning({ id: schedulingEmailCodes.id });
    signal.throwIfAborted();
    if (row === undefined)
      return refused(ERROR_IDS.DB_INSERT_FAILED, "code insert returned no row");
    return ok(row.id);
  });
}

export async function checkEmailCode(
  db: Db,
  a: CodeOwner & { code: string | undefined; now: Date },
  signal: AbortSignal,
): Promise<Result<string, AppError>> {
  if (a.code === undefined) return codeRequired();
  signal.throwIfAborted();
  const newest = db
    .select({ id: schedulingEmailCodes.id })
    .from(schedulingEmailCodes)
    .where(and(eq(schedulingEmailCodes.linkId, a.linkId), eq(schedulingEmailCodes.email, a.email)))
    .orderBy(desc(schedulingEmailCodes.sequence))
    .limit(1);
  const isRight = sql<boolean>`${schedulingEmailCodes.codeHash} = ${hashOf(a, a.code)}`;
  const [checked] = await db
    .update(schedulingEmailCodes)
    .set({ wrongGuesses: sql`${schedulingEmailCodes.wrongGuesses} + (NOT ${isRight})::int` })
    .where(
      and(
        eq(schedulingEmailCodes.id, newest),
        isNull(schedulingEmailCodes.usedAt),
        gt(schedulingEmailCodes.expiresAt, a.now),
        lt(schedulingEmailCodes.wrongGuesses, LIMITS.emailCodeWrongGuessesMax),
      ),
    )
    .returning({ id: schedulingEmailCodes.id, isRight });
  signal.throwIfAborted();
  return checked?.isRight === true ? ok(checked.id) : codeWrong();
}

export async function spendEmailCode(
  tx: DbOrTx,
  codeId: string,
  now: Date,
  signal: AbortSignal,
): Promise<boolean> {
  const used = await tx
    .update(schedulingEmailCodes)
    .set({ usedAt: now })
    .where(and(eq(schedulingEmailCodes.id, codeId), isNull(schedulingEmailCodes.usedAt)))
    .returning({ id: schedulingEmailCodes.id });
  signal.throwIfAborted();
  return used.length > 0;
}

export async function forgetEmailCode(db: Db, codeId: string): Promise<void> {
  await db.delete(schedulingEmailCodes).where(eq(schedulingEmailCodes.id, codeId));
}
