import { eq, sql } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { EMAIL_JOB_RETRY_LIMIT, PGBOSS_QUEUE_SCHEDULING_GOOGLE } from "@/constants/jobNames";
import { GOOGLE_RETRY_DELAY_MAX_SECONDS, GOOGLE_RETRY_DELAY_SECONDS } from "@/constants/scheduling";
import { schedulingBookings } from "@/db/schema";
import { requireBoss } from "@/jobs/requireBoss";
import { bossExecutorOn } from "@/jobs/txExecutor";
import type { DbOrTx } from "@/server/realtime/channelVersions";

export async function queueGoogleChange(
  tx: DbOrTx,
  bookingId: string,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const [changed] = await tx
    .update(schedulingBookings)
    .set({
      googleStatus: "pending",
      googleErrorId: null,
      googleRevision: sql`${schedulingBookings.googleRevision} + 1`,
    })
    .where(eq(schedulingBookings.id, bookingId))
    .returning({ revision: schedulingBookings.googleRevision });
  if (changed === undefined) {
    throw new AppError(ERROR_IDS.SCHED_BOOKING_NOT_FOUND, "booking to sync is missing", {
      bookingId,
    });
  }
  await enqueueGoogleSync(tx, { bookingId, revision: changed.revision }, signal);
}

export async function enqueueGoogleSync(
  tx: DbOrTx,
  payload: { bookingId: string; revision: number },
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const boss = requireBoss();
  if (boss === null) return;
  await boss.send(PGBOSS_QUEUE_SCHEDULING_GOOGLE, payload, {
    singletonKey: payload.bookingId,
    retryLimit: EMAIL_JOB_RETRY_LIMIT,
    retryDelay: GOOGLE_RETRY_DELAY_SECONDS,
    retryDelayMax: GOOGLE_RETRY_DELAY_MAX_SECONDS,
    retryBackoff: true,
    db: bossExecutorOn(tx),
  });
  signal.throwIfAborted();
}
