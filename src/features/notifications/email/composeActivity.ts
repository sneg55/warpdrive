import { NOTIFICATION_EMAIL } from "@/constants/notificationEmailStrings";
import type { EmailActivityFacts, NotificationEmailContext } from "@/types/notificationEmail";
import type { ComposedEmail, DetailRow } from "./composeTypes";
import { excerptOf, formatDue } from "./format";

const L = NOTIFICATION_EMAIL.labels;

function withArticle(noun: string): string {
  return /^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`;
}

function optionalRow(label: string, value: string | null): DetailRow[] {
  return value === null || value.trim() === "" ? [] : [{ label, value }];
}

export function activityRows(a: EmailActivityFacts, timeZone: string | null): DetailRow[] {
  return [
    { label: a.typeName ?? L.activity, value: a.subject },
    ...optionalRow(L.due, a.dueAt === null ? null : formatDue(a.dueAt, a.allDay, timeZone)),
    ...optionalRow(L.location, a.location),
    ...optionalRow(L.deal, a.dealTitle),
    ...optionalRow(L.person, a.personName),
    ...optionalRow(L.organization, a.orgName),
    ...optionalRow(L.note, a.note === null ? null : excerptOf(a.note)),
  ];
}

export function composeActivityAssigned(
  ctx: NotificationEmailContext,
  recipientName: string,
): ComposedEmail {
  const a = ctx.activity;
  const actor = ctx.actorName;
  const typeNoun = (a?.typeName ?? NOTIFICATION_EMAIL.activity).toLowerCase();
  return {
    subject:
      a === null
        ? "An activity was assigned to you in Warpdrive"
        : `${actor ?? NOTIFICATION_EMAIL.someone} assigned you ${withArticle(typeNoun)}: ${a.subject}`,
    intro:
      actor === null
        ? `${recipientName}, an activity was assigned to you.`
        : `${actor} assigned you an activity.`,
    rows: a === null ? [] : activityRows(a, ctx.timeZone),
  };
}

export function composeActivityReminder(
  ctx: NotificationEmailContext,
  recipientName: string,
  payload: Record<string, unknown>,
): ComposedEmail {
  const a = ctx.activity;
  const fromPayload = typeof payload.subject === "string" ? payload.subject : null;
  const activitySubject = a?.subject ?? fromPayload ?? NOTIFICATION_EMAIL.activity;
  return {
    subject: `Reminder: ${activitySubject} is due soon`,
    intro: `${recipientName}, your activity "${activitySubject}" is due soon.`,
    rows: a === null ? [] : activityRows(a, ctx.timeZone),
  };
}
