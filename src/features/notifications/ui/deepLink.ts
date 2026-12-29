import type { NotificationType } from "@/constants/notificationTypes";
import { entityHref } from "@/features/notifications/entityHref";
import { extensionHref } from "@/features/notifications/extension";
import { isMeetingNotification, meetingHref } from "@/features/notifications/meeting";
import type { NotificationFeedItem } from "@/types/notification";

const FALLBACK: Record<NotificationType, string> = {
  mention: "/",
  activity_assigned: "/activities/calendar",
  activity_reminder: "/activities/calendar",
  deal_followed_update: "/",
  email_open: "/inbox",
  email_click: "/inbox",
  deal_won: "/",
  deal_lost: "/",
  comment_reply: "/",
  deal_email_received: "/",
  meeting_booked: "/activities/calendar",
  meeting_changed: "/activities/calendar",
  meeting_invite_failed: "/activities/calendar",
  extension: "/",
};

function threadHref(item: NotificationFeedItem): string | null {
  const threadId = typeof item.payload.threadId === "string" ? item.payload.threadId : null;
  return threadId !== null ? `/inbox/${threadId}` : null;
}

export function notificationHref(item: NotificationFeedItem): string {
  if (isMeetingNotification(item.type)) {
    const href = meetingHref(item.payload, item.entityType, item.entityId);
    if (href !== null) return href;
  }
  if (item.type === "extension") {
    const href = extensionHref(item.payload);
    if (href !== null) return href;
  }
  if (item.type === "email_open" || item.type === "email_click") {
    return threadHref(item) ?? FALLBACK[item.type];
  }
  return entityHref(item.entityType, item.entityId) ?? FALLBACK[item.type];
}
