import { ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import type { Activity } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import { activityParentRef } from "@/features/activities/notifyHelpers";
import { canActorAccessParent } from "@/features/files/fileAuthz";
import {
  MEETING_NOTIFICATION_TYPE,
  type MeetingEvent,
  type MeetingPayload,
} from "@/features/notifications/meeting";
import { deliver } from "@/features/notifications/wire";
import { hydrateActor } from "@/server/hydrateActor";

async function parentSeenBy(db: Db, userId: string, activity: Activity, signal: AbortSignal) {
  const parent = activityParentRef(activity);
  const { entityType, entityId } = parent;
  if (entityType === null || entityId === null) return parent;
  const user = await hydrateActor(db, userId, signal);
  const visible =
    user !== null && (await canActorAccessParent(db, user, entityType, entityId, signal));
  signal.throwIfAborted();
  return visible ? parent : { entityType: null, entityId: null };
}

interface MeetingNews {
  event: MeetingEvent;
  booking: SchedulingBooking;
  activity: Activity;
  signal: AbortSignal;
}

export function notifyHost(db: Db, news: MeetingNews): Promise<void> {
  return notify(db, news.booking.hostId, news);
}

export async function notifyHostAndAssignee(db: Db, news: MeetingNews): Promise<void> {
  const people = new Set([news.booking.hostId, news.activity.assigneeId]);
  await Promise.all([...people].map((recipientId) => notify(db, recipientId, news)));
}

async function notify(
  db: Db,
  recipientId: string,
  { event, booking, activity, signal }: MeetingNews,
): Promise<void> {
  const payload: MeetingPayload = {
    event,
    activityId: activity.deletedAt === null ? activity.id : null,
    bookingId: booking.id,
    meetingName: booking.meetingName,
    inviteeName: booking.inviteeName,
    startsAt: activity.dueAt?.toISOString() ?? null,
  };
  try {
    const parent = await parentSeenBy(db, recipientId, activity, signal);
    await deliver(
      db,
      {
        recipientId,
        type: MEETING_NOTIFICATION_TYPE[event],
        ...parent,
        actorId: null,
        payload: { ...payload },
      },
      signal,
    );
  } catch (error) {
    signal.throwIfAborted();
    console.warn(`${ERROR_IDS.NOTIF_PRODUCE_FAILED} meeting notification failed`, {
      bookingId: booking.id,
      cause: error instanceof Error ? error.name : "unknown",
    });
  }
}
