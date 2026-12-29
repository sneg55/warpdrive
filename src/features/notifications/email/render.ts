import { env } from "@/config/env";
import { NOTIFICATION_EMAIL } from "@/constants/notificationEmailStrings";
import { entityHref } from "@/features/notifications/entityHref";
import { extensionHref } from "@/features/notifications/extension";
import { isMeetingNotification, meetingHref } from "@/features/notifications/meeting";
import type { NotificationRow } from "@/types/notification";
import { EMPTY_EMAIL_CONTEXT, type NotificationEmailContext } from "@/types/notificationEmail";
import { assertNever } from "@/types/result";
import { composeActivityAssigned, composeActivityReminder } from "./composeActivity";
import { composeMeeting } from "./composeMeeting";
import {
  composeCommentReply,
  composeDealClosed,
  composeDealEmailReceived,
  composeDealUpdate,
  composeExtension,
  composeMention,
  composeTracking,
} from "./composeRecord";
import type { ComposedEmail, DetailRow } from "./composeTypes";
import { escapeHtml, oneLine } from "./format";

const SUBJECT_MAX_CHARS = 150;
const LINE_MAX_CHARS = 400;

function compose(
  row: NotificationRow,
  recipientName: string,
  ctx: NotificationEmailContext,
): ComposedEmail {
  switch (row.type) {
    case "mention":
      return composeMention(ctx, recipientName);
    case "activity_assigned":
      return composeActivityAssigned(ctx, recipientName);
    case "activity_reminder":
      return composeActivityReminder(ctx, recipientName, row.payload);
    case "deal_followed_update":
      return composeDealUpdate(ctx, recipientName, row.payload);
    case "email_open":
      return composeTracking(ctx, recipientName, "open");
    case "email_click":
      return composeTracking(ctx, recipientName, "click");
    case "deal_won":
      return composeDealClosed(ctx, recipientName, "won");
    case "deal_lost":
      return composeDealClosed(ctx, recipientName, "lost");
    case "comment_reply":
      return composeCommentReply(ctx, recipientName);
    case "deal_email_received":
      return composeDealEmailReceived(ctx, recipientName);
    case "meeting_booked":
    case "meeting_changed":
    case "meeting_invite_failed":
      return composeMeeting(row, ctx);
    case "extension":
      return composeExtension(ctx, row.payload);
    default:
      return assertNever(row.type);
  }
}

function textBody(intro: string, rows: DetailRow[], link: string): string {
  const details = rows.map((r) => `  ${r.label}: ${r.value}`).join("\n");
  const middle = details === "" ? "" : `${details}\n\n`;
  return `${intro}\n\n${middle}${NOTIFICATION_EMAIL.openLinkText} ${link}`;
}

function htmlBody(intro: string, rows: DetailRow[], link: string): string {
  const cells = rows
    .map(
      (r) =>
        `<tr><td style="color:#6b7280;padding:2px 16px 2px 0;vertical-align:top;white-space:nowrap">${escapeHtml(r.label)}</td><td style="padding:2px 0">${escapeHtml(r.value)}</td></tr>`,
    )
    .join("");
  const table =
    cells === ""
      ? ""
      : `<table cellpadding="0" cellspacing="0" style="font-size:14px">${cells}</table>`;
  return `<p>${escapeHtml(intro)}</p>${table}<p><a href="${escapeHtml(link)}">${NOTIFICATION_EMAIL.openLinkHtml}</a></p>`;
}

function payloadHref(row: NotificationRow): string | null {
  if (row.type === "extension") return extensionHref(row.payload);
  if (!isMeetingNotification(row.type)) return null;
  return meetingHref(row.payload, row.entityType, row.entityId);
}

export function renderNotificationEmail(
  row: NotificationRow,
  recipientName: string,
  ctx: NotificationEmailContext = EMPTY_EMAIL_CONTEXT,
): { subject: string; text: string; html: string } {
  const path = payloadHref(row) ?? entityHref(row.entityType, row.entityId);
  const link = path !== null ? `${env.BASE_URL}${path}` : env.BASE_URL;
  const composed = compose(row, recipientName, ctx);
  const intro = oneLine(composed.intro, LINE_MAX_CHARS);
  const rows = composed.rows.map((r) => ({
    label: oneLine(r.label, LINE_MAX_CHARS),
    value: oneLine(r.value, LINE_MAX_CHARS),
  }));
  return {
    subject: oneLine(composed.subject, SUBJECT_MAX_CHARS),
    text: textBody(intro, rows, link),
    html: htmlBody(intro, rows, link),
  };
}
