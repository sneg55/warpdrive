import { sql } from "drizzle-orm";
import { SYNC_PAUSE_AFTER_HOURS } from "@/constants/email";
import { type AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { HTTP_FORBIDDEN, HTTP_TOO_MANY_REQUESTS } from "./provider/agenticHttp";
import { isSyncPausedError } from "./syncPausePredicate";

const GOOGLE_REFUSAL_STATUSES: readonly unknown[] = [HTTP_TOO_MANY_REQUESTS, HTTP_FORBIDDEN];
export const syncNotPaused = sql`last_error_id IS DISTINCT FROM ${ERROR_IDS.GMAIL_SYNC_PAUSED}`;
export const syncErrorClearedUnlessPaused = sql`CASE WHEN ${syncNotPaused} THEN NULL ELSE last_error_id END`;

interface PausedRow {
  previous_error_id: string | null;
  hours_since_last_sync: number;
}

export function isGoogleRefusal(error: AppError): boolean {
  return (
    error.id === ERROR_IDS.GMAIL_API_EXHAUSTED &&
    GOOGLE_REFUSAL_STATUSES.includes(error.context?.status)
  );
}

function refusalReason(error: AppError): string | null {
  const reason = error.context?.reason;
  return typeof reason === "string" ? reason : null;
}

export async function readSyncPaused(
  db: Db,
  accountId: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const res = await db.execute(sql`SELECT last_error_id FROM email_accounts WHERE id=${accountId}`);
  signal.throwIfAborted();
  const row = res.rows[0] as { last_error_id: string | null } | undefined;
  return isSyncPausedError(row?.last_error_id);
}

export async function listSyncableAccountIds(db: Db, signal: AbortSignal): Promise<string[]> {
  signal.throwIfAborted();
  const res = await db.execute(
    sql`SELECT id FROM email_accounts WHERE status <> 'disconnected' AND ${syncNotPaused}`,
  );
  signal.throwIfAborted();
  return (res.rows as { id: string }[]).map((row) => row.id);
}

export async function pauseRefusedSync(
  db: Db,
  accountId: string,
  error: AppError,
  signal: AbortSignal,
): Promise<boolean> {
  if (!isGoogleRefusal(error)) return false;
  signal.throwIfAborted();
  const res = await db.execute(sql`
    WITH target AS (
      SELECT id, last_error_id AS previous_error_id,
        floor(extract(epoch FROM now() - coalesce(last_sync_at, created_at)) / 3600)::int AS hours_since_last_sync
      FROM email_accounts
      WHERE id=${accountId} AND status <> 'disconnected'
        AND greatest(last_sync_at, reconnected_at, created_at) < now() - make_interval(hours => ${SYNC_PAUSE_AFTER_HOURS})
      FOR UPDATE
    )
    UPDATE email_accounts a
    SET status='connected', last_error_id=${ERROR_IDS.GMAIL_SYNC_PAUSED}, updated_at=now()
    FROM target WHERE a.id = target.id
    RETURNING target.previous_error_id, target.hours_since_last_sync
  `);
  signal.throwIfAborted();
  const row = res.rows[0] as PausedRow | undefined;
  if (row === undefined) return false;
  if (!isSyncPausedError(row.previous_error_id)) {
    console.warn("[email.sync] paused", {
      accountId,
      reason: refusalReason(error),
      hoursSinceLastSync: row.hours_since_last_sync,
    });
  }
  return true;
}
