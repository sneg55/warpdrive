import type { Job, PgBoss } from "pg-boss";
import {
  BACKOFF_START_MS,
  RATE_LIMITED_SYNC_DELAY_SECONDS,
  SYNC_CADENCE_SECONDS,
} from "@/constants/email";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import {
  EMAIL_JOB_RETRY_LIMIT,
  PGBOSS_QUEUE_EMAIL_SEND,
  PGBOSS_QUEUE_EMAIL_SYNC,
} from "@/constants/jobNames";
import { db } from "@/db/client";
import type { Result } from "@/types/result";
import { HTTP_TOO_MANY_REQUESTS } from "./provider/agenticHttp";
import { syncFailureDetail } from "./syncFailureDetail";
import { listSyncableAccountIds, pauseRefusedSync, readSyncPaused } from "./syncPause";
import { pendingTicksVia, reEnqueueSync, type SyncTickGate } from "./syncReEnqueue";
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

export interface SyncTickDeps extends SyncTickGate {
  pauseRefused: (accountId: string, cause: AppError) => Promise<boolean>;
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
  if (
    cause.id !== ERROR_IDS.GMAIL_API_EXHAUSTED ||
    cause.context?.status !== HTTP_TOO_MANY_REQUESTS
  )
    return null;
  const retryAfter = cause.context.retryAfterSeconds;
  const requested = typeof retryAfter === "number" ? retryAfter : RATE_LIMITED_SYNC_DELAY_SECONDS;
  return Math.max(SYNC_CADENCE_SECONDS, Math.ceil(requested));
}

export async function finishSyncTick(
  boss: Parameters<typeof reEnqueueSync>[0],
  accountId: string,
  result: Result<unknown, AppError>,
  deps: SyncTickDeps,
): Promise<boolean> {
  if (result.ok) {
    await reEnqueueSync(boss, accountId, deps);
    return true;
  }
  const failure = syncJobError(accountId, result.error);
  if (await deps.pauseRefused(accountId, result.error)) return false;
  const rateLimitedDelay = rateLimitedDelaySeconds(result.error);
  await reEnqueueSync(boss, accountId, deps, rateLimitedDelay ?? SYNC_CADENCE_SECONDS);
  if (rateLimitedDelay === null) throw failure;
  return false;
}

export async function runSyncTick(
  boss: Parameters<typeof reEnqueueSync>[0],
  accountId: string,
  sync: () => Promise<Result<unknown, AppError>>,
  deps: SyncTickDeps,
): Promise<boolean> {
  if (await deps.isPaused(accountId)) return false;
  return finishSyncTick(boss, accountId, await sync(), deps);
}

export async function registerEmailJobs(boss: PgBoss): Promise<void> {
  const startup = new AbortController().signal;
  await registerTeamBackfillWorker(db, boss, startup);
  await boss.createQueue(PGBOSS_QUEUE_EMAIL_SYNC);
  await boss.createQueue(PGBOSS_QUEUE_EMAIL_SEND);
  const pendingTicks = pendingTicksVia(db);

  await boss.work(PGBOSS_QUEUE_EMAIL_SYNC, async ([job]: Job<SyncJobData>[]) => {
    if (job === undefined) return;
    const accountId = job.data.accountId;
    const signal = AbortSignal.timeout(SYNC_JOB_TIMEOUT_MS);
    const deps: SyncTickDeps = {
      pendingTicks,
      isPaused: (id) => readSyncPaused(db, id, signal),
      pauseRefused: (id, cause) => pauseRefusedSync(db, id, cause, signal),
    };
    const sync = () => runSyncJob(db, { accountId, signal });
    if (!(await runSyncTick(boss, accountId, sync, deps))) return;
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

  for (const accountId of await listSyncableAccountIds(db, startup)) {
    await boss.send(
      PGBOSS_QUEUE_EMAIL_SYNC,
      { accountId },
      {
        startAfter: jitterFor(accountId),
        singletonKey: accountId,
        retryLimit: EMAIL_JOB_RETRY_LIMIT,
        retryBackoff: true,
        retryDelay: RETRY_DELAY_SECONDS,
      },
    );
  }
}
