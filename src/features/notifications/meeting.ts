import { z } from "zod";
import { ACTIVITY_LINK_PARAM } from "@/constants/activityLink";
import { NOTIFICATION_STRINGS } from "@/constants/notificationStrings";
import type { NotificationType } from "@/constants/notificationTypes";
import { SCHEDULING_PAGE_PATH } from "@/constants/scheduling";
import { entityHref } from "./entityHref";

export const MEETING_EVENTS = [
  "booked",
  "rescheduled",
  "cancelled",
  "invite_failed",
  "meet_refused",
  "removal_failed",
  "not_checked",
] as const;

export type MeetingEvent = (typeof MEETING_EVENTS)[number];

const CALLED_OFF: ReadonlySet<MeetingEvent> = new Set<MeetingEvent>([
  "cancelled",
  "removal_failed",
]);

export const MEETING_NOTIFICATION_TYPE = {
  booked: "meeting_booked",
  rescheduled: "meeting_changed",
  cancelled: "meeting_changed",
  invite_failed: "meeting_invite_failed",
  meet_refused: "meeting_invite_failed",
  removal_failed: "meeting_invite_failed",
  not_checked: "meeting_invite_failed",
} as const satisfies Record<MeetingEvent, NotificationType>;

const meetingPayloadSchema = z.object({
  event: z.enum(MEETING_EVENTS),
  activityId: z.string().nullable(),
  bookingId: z.string().optional(),
  meetingName: z.string(),
  inviteeName: z.string(),
  startsAt: z.iso.datetime().nullable(),
});

export type MeetingPayload = z.infer<typeof meetingPayloadSchema>;

const ACTIVITY_PATH = `/activities/calendar?${ACTIVITY_LINK_PARAM}=`;

const MEETING_TYPES: ReadonlySet<NotificationType> = new Set(
  Object.values(MEETING_NOTIFICATION_TYPE),
);

export function isMeetingNotification(type: NotificationType): boolean {
  return MEETING_TYPES.has(type);
}

export function parseMeetingPayload(payload: unknown): MeetingPayload | null {
  const parsed = meetingPayloadSchema.safeParse(payload);
  return parsed.success ? parsed.data : null;
}

export function meetingText(payload: unknown): string | null {
  const meeting = parseMeetingPayload(payload);
  if (meeting === null) return null;
  const text = NOTIFICATION_STRINGS.meeting[meeting.event];
  return text(meeting.inviteeName, meeting.meetingName);
}

export function meetingHref(
  payload: unknown,
  entityType: string | null,
  entityId: string | null,
): string | null {
  const meeting = parseMeetingPayload(payload);
  if (meeting === null) return null;
  if (!CALLED_OFF.has(meeting.event) && meeting.activityId !== null) {
    return `${ACTIVITY_PATH}${encodeURIComponent(meeting.activityId)}`;
  }
  return entityHref(entityType, entityId) ?? SCHEDULING_PAGE_PATH;
}
