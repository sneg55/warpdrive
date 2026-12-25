import { PGBOSS_QUEUE_ACTIVITY_REMINDER } from "@/constants/jobNames";
import type { Activity } from "@/db/schema";
import { captureServerError } from "@/features/observability/server";
import { requireBoss } from "@/jobs/requireBoss";
import { scheduleReminder } from "./reminders";

async function cancelQueuedReminders(activityId: string): Promise<void> {
  const boss = requireBoss();
  if (boss === null) return;
  const queued = await boss.findJobs(PGBOSS_QUEUE_ACTIVITY_REMINDER, {
    key: activityId,
    queued: true,
  });
  if (queued.length === 0) return;
  await boss.cancel(
    PGBOSS_QUEUE_ACTIVITY_REMINDER,
    queued.map((job) => job.id),
  );
}

export async function moveReminder(
  before: Pick<Activity, "dueAt">,
  after: Pick<Activity, "id" | "dueAt">,
  signal: AbortSignal,
): Promise<void> {
  if (before.dueAt?.getTime() === after.dueAt?.getTime()) return;
  await cancelQueuedReminders(after.id);
  if (after.dueAt === null || after.dueAt.getTime() <= Date.now()) return;
  await scheduleReminder(after.id, after.dueAt, signal);
}

export async function rescheduleReminderAfterEdit(
  actorId: string,
  before: Pick<Activity, "dueAt">,
  after: Pick<Activity, "id" | "dueAt">,
  signal: AbortSignal,
): Promise<void> {
  try {
    await moveReminder(before, after, signal);
  } catch (e) {
    console.error("rescheduleReminderAfterEdit: reminder rescheduling failed", e);
    captureServerError(actorId, e, { action: "rescheduleReminderAfterEdit" });
  }
}
