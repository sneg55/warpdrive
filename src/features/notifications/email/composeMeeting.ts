import { NOTIFICATION_EMAIL } from "@/constants/notificationEmailStrings";
import { NOTIFICATION_STRINGS } from "@/constants/notificationStrings";
import type { NotificationRow } from "@/types/notification";
import type { NotificationEmailContext } from "@/types/notificationEmail";
import { meetingText, parseMeetingPayload } from "../meeting";
import type { ComposedEmail } from "./composeTypes";
import { formatDue } from "./format";

const L = NOTIFICATION_EMAIL.labels;

export function composeMeeting(row: NotificationRow, ctx: NotificationEmailContext): ComposedEmail {
  const meeting = parseMeetingPayload(row.payload);
  const line = meetingText(row.payload);
  if (meeting === null || line === null) {
    const labels: Record<string, string> = NOTIFICATION_STRINGS.labels;
    const fallback = labels[row.type] ?? NOTIFICATION_STRINGS.labels.fallback;
    return { subject: fallback, intro: fallback, rows: [] };
  }
  const { meetingName, inviteeName, startsAt } = meeting;
  const time =
    startsAt === null
      ? []
      : [{ label: L.time, value: formatDue(new Date(startsAt), false, ctx.timeZone) }];
  return {
    subject: line,
    intro: line,
    rows: [
      { label: L.meeting, value: meetingName },
      { label: L.invitee, value: inviteeName },
      ...time,
    ],
  };
}
