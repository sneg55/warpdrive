import { sql } from "drizzle-orm";
import type { Job, PgBoss } from "pg-boss";
import {
  BACKOFF_START_MS,
  RATE_LIMITED_SYNC_DELAY_SECONDS,
  SYNC_CADENCE_SECONDS,
} from "@/constants/email";
import { AppError } from "@/constants/errorIds";
import {
  EMAIL_JOB_RETRY_LIMIT,
  PGBOSS_QUEUE_EMAIL_SEND,
  PGBOSS_QUEUE_EMAIL_SYNC,
} from "@/constants/jobNames";
import { db } from "@/db/client";
import type { Result } from "@/types/result";
import { HTTP_TOO_MANY_REQUESTS } from "./provider/agenticHttp";
import { syncFailureDetail } from "./syncFailureDetail";
import { type PendingTickCount, pendingTicksVia, reEnqueueSync } from "./syncReEnqueue";
import {
  enqueuePendingBackfill,
  enqueueTeamBackfill,
  registerTeamBackfillWorker,
} from "./teamBackfillJobs";
import { jitterFor, runSendJob, runSyncJob } from "./worker";

interface SyncJobData {
  accountId: string;
}
interface SendJobData {
  accountId: string;
  idempotencyKey: string;
}

const RETRY_DELAY_SECONDS = Math.ceil(BACKOFF_START_MS / 1000);
const SYNC_JOB_TIMEOUT_MS = 60_000;
const SEND_JOB_TIMEOUT_MS = 30_000;

export function syncJobError(accountId: string, cause: AppError): AppError {
  const detail = syncFailureDetail(cause);
  console.error("[email.sync] failed", { accountId, ...detail });
  return new AppError(cause.id, "email sync job failed", { accountId, ...detail });
}

function rateLimitedDelaySeconds(cause: AppError): number | null {
  if (cause.id !== "E_GMAIL_001" || cause.context?.status !== HTTP_TOO_MANY_REQUESTS) return null;
  const retryAfter = cause.context.retryAfterSeconds;
  const requested = typeof retryAfter === "number" ? retryAfter : RATE_LIMITED_SYNC_DELAY_SECONDS;
  return Math.max(SYNC_CADENCE_SECONDS, Math.ceil(requested));
}

export async function finishSyncTick(
  boss: Parameters<typeof reEnqueueSync>[0],
  accountId: string,
  result: Result<unknown, AppError>,
  pendingTicks: PendingTickCount,
): Promise<boolean> {
  if (result.ok) {
    await reEnqueueSync(boss, accountId, pendingTicks);
    return true;
  }
  const rateLimitedDelay = rateLimitedDelaySeconds(result.error);
  await reEnqueueSync(boss, accountId, pendingTicks, rateLimitedDelay ?? SYNC_CADENCE_SECONDS);
  const failure = syncJobError(accountId, result.error);
  if (rateLimitedDelay === null) throw failure;
  return false;
}

export async function registerEmailJobs(boss: PgBoss): Promise<void> {
  await registerTeamBackfillWorker(db, boss, new AbortController().signal);
  await boss.createQueue(PGBOSS_QUEUE_EMAIL_SYNC);
  await boss.createQueue(PGBOSS_QUEUE_EMAIL_SEND);
  const pendingTicks = pendingTicksVia(db);

  await boss.work(PGBOSS_QUEUE_EMAIL_SYNC, async ([job]: Job<SyncJobData>[]) => {
    if (job === undefined) return;
    const accountId = job.data.accountId;
    const signal = AbortSignal.timeout(SYNC_JOB_TIMEOUT_MS);
    const r = await runSyncJob(db, { accountId, signal });
    if (!(await finishSyncTick(boss, accountId, r, pendingTicks))) return;
    await enqueuePendingBackfill(
      db,
      accountId,
      (id, signal) => enqueueTeamBackfill(boss, id, signal),
      signal,
    );
  });

  await boss.work(PGBOSS_QUEUE_EMAIL_SEND, async ([job]: Job<SendJobData>[]) => {
    if (job === undefined) return;
    const { accountId, idempotencyKey } = job.data;
    const signal = AbortSignal.timeout(SEND_JOB_TIMEOUT_MS);
    const r = await runSendJob(db, { accountId, idempotencyKey, signal });
    if (!r.ok) {
      const detail = syncFailureDetail(r.error);
      console.error("[email.send] failed", { accountId, ...detail });
      throw new AppError(r.error.id, "email send job failed", { accountId, ...detail });
    }
  });

  const rows = (await db.execute(sql`SELECT id FROM email_accounts WHERE status <> 'disconnected'`))
    .rows as { id: string }[];
  for (const row of rows) {
    await boss.send(
      PGBOSS_QUEUE_EMAIL_SYNC,
      { accountId: row.id },
      {
        startAfter: jitterFor(row.id),
        singletonKey: row.id,
        retryLimit: EMAIL_JOB_RETRY_LIMIT,
        retryBackoff: true,
        retryDelay: RETRY_DELAY_SECONDS,
      },
    );
  }
}
