import { sql } from "drizzle-orm";
import type { MAIL_FOLLOW_UP_STATUS } from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { AuthUser } from "@/features/permissions/types";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { mailboxAccessPredicate } from "./mailboxAccess";
import {
  findUnknownMailLabelKeys,
  hasLabelKey,
  lockMailLabelCatalog,
  withoutLabelKey,
} from "./mailLabelsRepo";

export type MailFollowUpStatus = (typeof MAIL_FOLLOW_UP_STATUS)[number];

async function updateOwnedThread(
  db: DbOrTx,
  actor: AuthUser,
  threadId: string,
  set: ReturnType<typeof sql>,
  signal: AbortSignal,
): Promise<Result<{ threadId: string }, AppError>> {
  signal.throwIfAborted();
  const row = (
    await db.execute(sql`
      UPDATE email_threads t
      SET ${set}
      FROM email_accounts a
      WHERE t.account_id = a.id AND t.id = ${threadId} AND ${mailboxAccessPredicate(actor.id)}
      RETURNING t.id
    `)
  ).rows[0] as { id: string } | undefined;
  signal.throwIfAborted();
  if (row === undefined)
    return err(new AppError(ERROR_IDS.GMAIL_THREAD_NOT_FOUND, "thread not found", {}));
  return ok({ threadId: row.id });
}

export function setFollowUpStatus(
  db: Db,
  args: { actor: AuthUser; threadId: string; status: MailFollowUpStatus },
  signal: AbortSignal,
): Promise<Result<{ threadId: string }, AppError>> {
  return updateOwnedThread(
    db,
    args.actor,
    args.threadId,
    sql`follow_up_status = ${args.status}`,
    signal,
  );
}

export function setThreadLabel(
  db: Db,
  args: { actor: AuthUser; threadId: string; key: string; applied: boolean },
  signal: AbortSignal,
): Promise<Result<{ threadId: string }, AppError>> {
  const { actor, threadId, key } = args;
  const current = sql`t.labels`;
  if (!args.applied) {
    return updateOwnedThread(
      db,
      actor,
      threadId,
      sql`labels = ${withoutLabelKey(current, key)}`,
      signal,
    );
  }
  return db.transaction(async (tx) => {
    await lockMailLabelCatalog(tx, "shared", signal);
    const unknown = await findUnknownMailLabelKeys(tx, [key], signal);
    if (unknown.length > 0) {
      return err(
        new AppError(ERROR_IDS.GMAIL_MAIL_LABEL_UNKNOWN, "unknown mail label key", { key }),
      );
    }
    return updateOwnedThread(
      tx,
      actor,
      threadId,
      sql`labels = CASE WHEN ${hasLabelKey(current, key)} THEN t.labels ELSE array_append(t.labels, ${key}) END`,
      signal,
    );
  });
}
