import { sql } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { ok, type Result } from "@/types/result";
import type { MailProvider } from "./provider/types";
import { syncNotPaused } from "./syncPause";

export async function runTeamBackfillPage(
  db: Db,
  args: {
    accountId: string;
    provider: MailProvider;
    signal: AbortSignal;
  },
): Promise<Result<{ done: boolean }, AppError>> {
  const { accountId, provider, signal } = args;
  signal.throwIfAborted();
  const rows = await db.execute(sql`SELECT backfill_days, backfill_status
    FROM email_accounts WHERE id=${accountId} AND kind='team' AND status<>'disconnected'
    AND ${syncNotPaused}
    AND EXISTS (SELECT 1 FROM email_account_members WHERE account_id=${accountId})`);
  signal.throwIfAborted();
  const account = rows.rows[0] as
    | { backfill_days: number | null; backfill_status: string | null }
    | undefined;
  if (account === undefined || account.backfill_days === null || account.backfill_status === "done")
    return ok({ done: true });
  return provider.backfill(db, {
    accountId,
    sinceDays: account.backfill_days,
    signal,
  });
}
