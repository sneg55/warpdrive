import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { type Activity, activities } from "@/db/schema/activities";
import { notifyActivityAssigned } from "@/features/notifications/wire";

interface NotifyOnActivityCreatedArgs {
  activity: Activity;
  actorId: string;
  signal: AbortSignal;
}

export function activityParentRef(activity: Activity): {
  entityType: string | null;
  entityId: string | null;
} {
  if (activity.dealId !== null) return { entityType: "deal", entityId: activity.dealId };
  if (activity.personId !== null) return { entityType: "person", entityId: activity.personId };
  if (activity.orgId !== null) return { entityType: "organization", entityId: activity.orgId };
  return { entityType: null, entityId: null };
}

export async function notifyOnActivityCreated(
  db: Db,
  args: NotifyOnActivityCreatedArgs,
): Promise<void> {
  const { activity, actorId, signal } = args;
  try {
    const parent = activityParentRef(activity);
    await notifyActivityAssigned(db, {
      activityId: activity.id,
      assigneeId: activity.assigneeId,
      actorId,
      entityType: parent.entityType,
      entityId: parent.entityId,
      subject: activity.subject,
      signal,
    });
  } catch (err) {
    console.warn("notifyOnActivityCreated: notification failed (best-effort)", { err });
  }
}

export async function readAssigneeId(
  db: Db,
  activityId: string,
  signal: AbortSignal,
): Promise<string | null> {
  try {
    const [row] = await db
      .select({ assigneeId: activities.assigneeId })
      .from(activities)
      .where(eq(activities.id, activityId));
    signal.throwIfAborted();
    return row?.assigneeId ?? null;
  } catch (e) {
    signal.throwIfAborted();
    console.warn("readAssigneeId: lookup failed, reassignment will not notify", { e });
    return null;
  }
}

export async function notifyOnActivityReassigned(
  db: Db,
  args: NotifyOnActivityCreatedArgs & { previousAssigneeId: string | null },
): Promise<void> {
  if (args.previousAssigneeId === null) return;
  if (args.activity.assigneeId === args.previousAssigneeId) return;
  await notifyOnActivityCreated(db, args);
}
