import { eq } from "drizzle-orm";
import type { JobWithMetadata, PgBoss } from "pg-boss";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { PGBOSS_QUEUE_SCHEDULING_GOOGLE } from "@/constants/jobNames";
import {
  GOOGLE_JOB_EXPIRE_SECONDS,
  GOOGLE_JOB_TIMEOUT_MS,
  GOOGLE_RECORD_TIMEOUT_MS,
} from "@/constants/scheduling";
import type { Db } from "@/db/client";
import { activities, schedulingBookings } from "@/db/schema";
import type { SchedulingDeps } from "../offered";
import { resolveCalendarVia } from "./access";
import { queueGoogleChange } from "./enqueue";
import { calendarUnavailable } from "./failures";
import { reconcileBooking, type SyncJob } from "./reconcile";
import { recordFailure } from "./recordFailure";
import { googleJobPayloadSchema } from "./schemas";
import { unfinishedBy } from "./unsent";

export function isRetryable(error: AppError): boolean {
  return error.id === ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE;
}

async function attempt(
  db: Db,
  deps: SchedulingDeps,
  job: SyncJob,
  signal: AbortSignal,
): Promise<AppError | null> {
  const { bookingId, finalAttempt } = job;
  try {
    const result = await reconcileBooking(db, deps, job, signal);
    return result.ok ? null : result.error;
  } catch (error) {
    console.error(`${ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE} google sync threw`, {
      bookingId,
      cause: error instanceof Error ? error.name : "unknown",
    });
    if (!finalAttempt) signal.throwIfAborted();
    return calendarUnavailable();
  }
}

export async function handleGoogleJob(
  db: Db,
  deps: SchedulingDeps,
  job: SyncJob,
  signal: AbortSignal,
): Promise<void> {
  const failure = await attempt(db, deps, job, signal);
  if (failure === null) return;
  if (isRetryable(failure) && !job.finalAttempt) {
    throw new AppError(failure.id, "google sync will be retried", { bookingId: job.bookingId });
  }
  const recording = AbortSignal.timeout(GOOGLE_RECORD_TIMEOUT_MS);
  await recordFailure(db, job, { errorId: failure.id, now: deps.now() }, recording);
}

export interface RequeueOutcome {
  queued: number;
  failed: number;
}

export async function requeueUnsent(
  db: Db,
  hostId: string,
  signal: AbortSignal,
): Promise<RequeueOutcome> {
  signal.throwIfAborted();
  const unsent = await db
    .select({ id: schedulingBookings.id })
    .from(schedulingBookings)
    .innerJoin(activities, eq(activities.id, schedulingBookings.activityId))
    .where(unfinishedBy(hostId, new Date()));
  signal.throwIfAborted();
  let queued = 0;
  for (const { id } of unsent) {
    try {
      await db.transaction((tx) => queueGoogleChange(tx, id, signal));
      queued += 1;
    } catch (error) {
      signal.throwIfAborted();
      console.error(`${ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE} unsent booking was not queued`, {
        bookingId: id,
        cause: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  return { queued, failed: unsent.length - queued };
}

async function runQueued(
  db: Db,
  deps: SchedulingDeps,
  job: JobWithMetadata<unknown>,
): Promise<void> {
  const payload = googleJobPayloadSchema.safeParse(job.data);
  if (!payload.success) {
    console.error(`${ERROR_IDS.SCHED_INPUT_INVALID} google sync payload refused`, { job: job.id });
    return;
  }
  const finalAttempt = job.retryCount >= job.retryLimit;
  const signal = AbortSignal.timeout(GOOGLE_JOB_TIMEOUT_MS);
  await handleGoogleJob(db, deps, { ...payload.data, finalAttempt }, signal);
}

export async function registerGoogleSyncWorker(
  db: Db,
  boss: PgBoss,
  deps: SchedulingDeps,
): Promise<void> {
  await boss.createQueue(PGBOSS_QUEUE_SCHEDULING_GOOGLE, {
    policy: "singleton",
    expireInSeconds: GOOGLE_JOB_EXPIRE_SECONDS,
  });
  await boss.work(
    PGBOSS_QUEUE_SCHEDULING_GOOGLE,
    { includeMetadata: true },
    async ([job]: JobWithMetadata<unknown>[]) => {
      if (job !== undefined) await runQueued(db, deps, job);
    },
  );
}

export async function registerGoogleSyncJob(boss: PgBoss): Promise<void> {
  const { db } = await import("@/db/client");
  await registerGoogleSyncWorker(db, boss, {
    resolveCalendar: resolveCalendarVia(db),
    now: () => new Date(),
  });
}
