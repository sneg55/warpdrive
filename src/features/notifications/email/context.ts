import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  comments,
  deals,
  emailMessages,
  leads,
  notes,
  organizations,
  persons,
  userPreferences,
  users,
} from "@/db/schema";
import { canActorAccessParent } from "@/features/files/fileAuthz";
import type { AuthUser } from "@/features/permissions/types";
import { readBaseCurrency } from "@/features/settings/readBaseCurrency";
import type { NotificationRow } from "@/types/notification";
import type { EmailRecordKind, NotificationEmailContext } from "@/types/notificationEmail";
import { loadActivityFacts } from "./contextActivity";

type Ctx = NotificationEmailContext;

function idOf(v: unknown): string | null {
  return typeof v === "string" && v !== "" ? v : null;
}

function isRecordKind(v: string | null): v is EmailRecordKind {
  return v === "deal" || v === "person" || v === "organization" || v === "lead";
}

async function actorName(db: Db, actorId: string | null, signal: AbortSignal) {
  if (actorId === null) return null;
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, actorId));
  signal.throwIfAborted();
  return row?.name ?? null;
}

async function timeZone(db: Db, userId: string, signal: AbortSignal) {
  const [row] = await db
    .select({ tz: userPreferences.timezone })
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId));
  signal.throwIfAborted();
  return row?.tz ?? null;
}

async function recordFacts(
  db: Db,
  row: NotificationRow,
  signal: AbortSignal,
): Promise<Pick<Ctx, "record" | "dealValue">> {
  const kind = row.entityType;
  const id = row.entityId;
  if (!isRecordKind(kind) || id === null) return { record: null, dealValue: null };
  if (kind === "deal") {
    const [d] = await db
      .select({ title: deals.title, value: deals.value })
      .from(deals)
      .where(eq(deals.id, id));
    signal.throwIfAborted();
    if (d === undefined) return { record: null, dealValue: null };
    const currency = d.value === null ? null : await readBaseCurrency(db, signal);
    return {
      record: { kind, name: d.title },
      dealValue: d.value === null || currency === null ? null : { amount: d.value, currency },
    };
  }
  if (kind === "lead") {
    const [l] = await db.select({ title: leads.title }).from(leads).where(eq(leads.id, id));
    signal.throwIfAborted();
    return { record: l === undefined ? null : { kind, name: l.title }, dealValue: null };
  }
  const table = kind === "person" ? persons : organizations;
  const [r] = await db.select({ name: table.name }).from(table).where(eq(table.id, id));
  signal.throwIfAborted();
  return { record: r === undefined ? null : { kind, name: r.name }, dealValue: null };
}

async function noteText(db: Db, noteId: string, signal: AbortSignal) {
  const [n] = await db
    .select({ text: notes.bodyPlain })
    .from(notes)
    .where(and(eq(notes.id, noteId), isNull(notes.deletedAt)));
  signal.throwIfAborted();
  return n?.text ?? null;
}

async function commentText(db: Db, commentId: string, signal: AbortSignal) {
  const [c] = await db
    .select({ text: comments.body })
    .from(comments)
    .innerJoin(notes, eq(notes.id, comments.noteId))
    .where(and(eq(comments.id, commentId), isNull(notes.deletedAt)));
  signal.throwIfAborted();
  return c?.text ?? null;
}

async function excerpt(db: Db, row: NotificationRow, signal: AbortSignal): Promise<Ctx["excerpt"]> {
  const p = row.payload;
  const isNoteMention = row.type === "mention" && p.source === "note";
  const commentId =
    row.type === "comment_reply"
      ? idOf(p.commentId)
      : row.type === "mention" && p.source === "comment"
        ? idOf(p.sourceId)
        : null;
  const noteId = isNoteMention ? idOf(p.sourceId) : null;
  if (noteId !== null) {
    const text = await noteText(db, noteId, signal);
    return text === null || text === "" ? null : { kind: "note", text };
  }
  if (commentId !== null) {
    const text = await commentText(db, commentId, signal);
    return text === null || text === "" ? null : { kind: "comment", text };
  }
  return null;
}

async function trackedEmail(db: Db, row: NotificationRow, signal: AbortSignal) {
  const isTracking = row.type === "email_open" || row.type === "email_click";
  if (!isTracking || row.entityType !== "email_message" || row.entityId === null) return null;
  const [m] = await db
    .select({ subject: emailMessages.subject, to: emailMessages.toEmails })
    .from(emailMessages)
    .where(eq(emailMessages.id, row.entityId));
  signal.throwIfAborted();
  if (m === undefined) return null;
  const to = Array.isArray(m.to) ? m.to.filter((x): x is string => typeof x === "string") : [];
  return { subject: m.subject, to };
}

async function receivedEmail(
  db: Db,
  row: NotificationRow,
  recipient: AuthUser,
  signal: AbortSignal,
): Promise<Ctx["receivedEmail"]> {
  if (row.type !== "deal_email_received") return null;
  const messageId = idOf(row.payload.messageId);
  if (messageId === null) return null;
  if (!(await canActorAccessParent(db, recipient, "email_message", messageId, signal))) return null;
  const [m] = await db
    .select({ subject: emailMessages.subject, fromEmail: emailMessages.fromEmail })
    .from(emailMessages)
    .where(eq(emailMessages.id, messageId));
  signal.throwIfAborted();
  return m ?? null;
}

async function activityFacts(
  db: Db,
  row: NotificationRow,
  recipient: AuthUser,
  signal: AbortSignal,
) {
  if (row.type !== "activity_assigned" && row.type !== "activity_reminder") return null;
  const activityId = idOf(row.payload.activityId);
  return activityId === null ? null : loadActivityFacts(db, recipient, activityId, signal);
}

export async function loadEmailContext(
  db: Db,
  row: NotificationRow,
  recipient: AuthUser,
  signal: AbortSignal,
): Promise<NotificationEmailContext> {
  const { record, dealValue } = await recordFacts(db, row, signal);
  return {
    actorName: await actorName(db, row.actorId, signal),
    timeZone: await timeZone(db, row.userId, signal),
    record,
    dealValue,
    activity: await activityFacts(db, row, recipient, signal),
    excerpt: await excerpt(db, row, signal),
    trackedEmail: await trackedEmail(db, row, signal),
    receivedEmail: await receivedEmail(db, row, recipient, signal),
  };
}
