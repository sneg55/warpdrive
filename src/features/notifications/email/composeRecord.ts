import { NOTIFICATION_EMAIL } from "@/constants/notificationEmailStrings";
import { NOTIFICATION_STRINGS } from "@/constants/notificationStrings";
import { extensionText } from "@/features/notifications/extension";
import { formatCurrency } from "@/lib/formatCurrency";
import type { NotificationEmailContext } from "@/types/notificationEmail";
import type { ComposedEmail, DetailRow } from "./composeTypes";
import { excerptOf } from "./format";

const L = NOTIFICATION_EMAIL.labels;

type Payload = Record<string, unknown>;

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

function recordRows(ctx: NotificationEmailContext): DetailRow[] {
  return ctx.record === null ? [] : [{ label: L[ctx.record.kind], value: ctx.record.name }];
}

function rowIf(label: string, value: string | null): DetailRow[] {
  return value === null ? [] : [{ label, value }];
}

function excerptRows(ctx: NotificationEmailContext): DetailRow[] {
  if (ctx.excerpt === null) return [];
  return [{ label: L[ctx.excerpt.kind], value: excerptOf(ctx.excerpt.text) }];
}

export function composeExtension(ctx: NotificationEmailContext, payload: Payload): ComposedEmail {
  const line = extensionText(payload) ?? NOTIFICATION_STRINGS.labels.fallback;
  return { subject: line, intro: line, rows: recordRows(ctx) };
}

export function composeDealClosed(
  ctx: NotificationEmailContext,
  recipientName: string,
  status: "won" | "lost",
): ComposedEmail {
  const name = ctx.record?.name ?? null;
  const actor = ctx.actorName;
  const value =
    ctx.dealValue === null ? null : formatCurrency(ctx.dealValue.amount, ctx.dealValue.currency);
  const fallbackSubject = status === "won" ? "Deal won!" : "Deal lost";
  return {
    subject: name === null ? fallbackSubject : `Deal ${status}: ${name}`,
    intro:
      actor !== null && name !== null
        ? `${actor} marked ${name} as ${status}.`
        : `${recipientName}, a deal was marked as ${status}.`,
    rows: [...recordRows(ctx), ...rowIf(L.value, value === "" ? null : value)],
  };
}

export function composeDealUpdate(
  ctx: NotificationEmailContext,
  recipientName: string,
  payload: Payload,
): ComposedEmail {
  const name = ctx.record?.name ?? null;
  const actor = ctx.actorName;
  const named = actor !== null && name !== null;
  return {
    subject: named ? `${actor} updated ${name}` : "A deal you follow has an update",
    intro: named
      ? `${actor} updated ${name}.`
      : `${recipientName}, a deal you are following has been updated.`,
    rows: [...recordRows(ctx), ...rowIf(L.change, str(payload.changeSummary))],
  };
}

export function composeDealEmailReceived(
  ctx: NotificationEmailContext,
  recipientName: string,
): ComposedEmail {
  const name = ctx.record?.name ?? null;
  const received = ctx.receivedEmail;
  const emailSubject = received === null ? null : str(received.subject);
  const target = name ?? "a deal";
  return {
    subject:
      emailSubject === null ? `New email on ${target}` : `New email on ${target}: ${emailSubject}`,
    intro: `${recipientName}, a new email arrived on a deal you follow.`,
    rows: [
      ...rowIf(L.from, received === null ? null : received.fromEmail),
      ...rowIf(L.subject, emailSubject),
      ...recordRows(ctx),
    ],
  };
}

export function composeMention(
  ctx: NotificationEmailContext,
  recipientName: string,
): ComposedEmail {
  const name = ctx.record?.name ?? null;
  const actor = ctx.actorName;
  return {
    subject:
      actor === null
        ? "Somebody mentioned you in Warpdrive"
        : `${actor} mentioned you ${name === null ? "in Warpdrive" : `on ${name}`}`,
    intro: actor === null ? `${recipientName}, somebody mentioned you.` : `${actor} mentioned you.`,
    rows: [...recordRows(ctx), ...excerptRows(ctx)],
  };
}

export function composeCommentReply(
  ctx: NotificationEmailContext,
  recipientName: string,
): ComposedEmail {
  const name = ctx.record?.name ?? null;
  const actor = ctx.actorName;
  return {
    subject:
      actor === null
        ? "Someone replied to your comment in Warpdrive"
        : `${actor} replied to a comment ${name === null ? "in Warpdrive" : `on ${name}`}`,
    intro:
      actor === null
        ? `${recipientName}, somebody replied to your comment.`
        : `${actor} replied to your comment.`,
    rows: [...recordRows(ctx), ...excerptRows(ctx)],
  };
}

export function composeTracking(
  ctx: NotificationEmailContext,
  recipientName: string,
  kind: "open" | "click",
): ComposedEmail {
  const tracked = ctx.trackedEmail;
  const subjectLine = tracked?.subject ?? null;
  const base = kind === "open" ? "Your email was opened" : "A link in your email was clicked";
  const to = tracked === null || tracked.to.length === 0 ? null : tracked.to.join(", ");
  return {
    subject: subjectLine === null ? base : `${base}: ${subjectLine}`,
    intro:
      kind === "open"
        ? `${recipientName}, someone opened your email.`
        : `${recipientName}, someone clicked a link in your email.`,
    rows: [...rowIf(L.subject, subjectLine), ...rowIf(L.to, to)],
  };
}
