import { and, desc, eq, isNull } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "@/db/schema";
import {
  activities,
  activityTypes,
  emailMessages,
  emailThreads,
  notes,
  organizations,
  persons,
  users,
} from "@/db/schema";
import { leads } from "@/db/schema/leads";
import type { CalendarActivity } from "@/features/activities/calendar";
import { linkedParentVisible } from "@/features/activities/parentLinkVisibility";
import { listChangeLogForViewer } from "@/features/collaboration/changeLog";
import {
  buildHistoryTimeline,
  type HistoryItem,
  type NoteItem,
} from "@/features/deal-workspace/historyTimeline";
import { sanitizeAuthorHtml } from "@/features/email/sanitizeHtml";
import type { AuthUser } from "@/features/permissions/types";
import type { DealVisibilitySession } from "@/types/session";
import { leadVisibilityClause } from "./visibility";

type Db = NodePgDatabase<typeof schema>;

function sessionActor(session: DealVisibilitySession): AuthUser {
  return {
    id: session.userId,
    type: session.isAdmin ? "admin" : "regular",
    isActive: session.isActive,
    groupIds: new Set(session.visibilityGroupIds),
    managedUserIds: new Set(session.managedUserIds ?? []),
  };
}

export interface LeadTimelineEmail {
  id: string;
  subject: string | null;
  snippet: string | null;
  direction: string;
  fromEmail: string;
  sentAt: Date | null;
}

export interface LeadTimelineResult {
  items: HistoryItem[];
  emails: LeadTimelineEmail[];
}

const EMPTY: LeadTimelineResult = { items: [], emails: [] };

function readableNote(
  row: { note: string | null; personId: string | null; orgId: string | null },
  personOk: boolean,
  orgOk: boolean,
): string | null {
  const contactHidden = (row.personId !== null && !personOk) || (row.orgId !== null && !orgOk);
  return row.note === null || contactHidden ? null : sanitizeAuthorHtml(row.note);
}

export async function leadTimeline(
  db: Db,
  session: DealVisibilitySession,
  leadId: string,
  signal: AbortSignal,
): Promise<LeadTimelineResult> {
  signal.throwIfAborted();
  const [visible] = await db
    .select({ id: leads.id })
    .from(leads)
    .where(and(eq(leads.id, leadId), isNull(leads.deletedAt), leadVisibilityClause(session)));
  if (visible === undefined) return EMPTY;
  signal.throwIfAborted();

  const noteRows = await db
    .select({
      id: notes.id,
      body: notes.body,
      createdAt: notes.createdAt,
      actorName: users.name,
    })
    .from(notes)
    .leftJoin(users, eq(users.id, notes.authorId))
    .where(and(eq(notes.entityType, "lead"), eq(notes.entityId, leadId), isNull(notes.deletedAt)))
    .orderBy(desc(notes.createdAt));
  const noteItems: NoteItem[] = noteRows.map((n) => ({
    id: n.id,
    body: n.body,
    createdAt: n.createdAt,
    actorName: n.actorName,
  }));
  signal.throwIfAborted();

  const activityRows = await db
    .select({
      id: activities.id,
      subject: activities.subject,
      dueAt: activities.dueAt,
      allDay: activities.allDay,
      durationMinutes: activities.durationMinutes,
      typeKey: activityTypes.key,
      done: activities.done,
      doneAt: activities.doneAt,
      videoCallUrl: activities.videoCallUrl,
      note: activities.note,
      personId: activities.personId,
      orgId: activities.orgId,
      ownerName: users.name,
      personVisibleId: persons.id,
      personName: persons.name,
      personOwnerId: persons.ownerId,
      personLevel: persons.visibilityLevel,
      personGroupId: persons.visibilityGroupId,
      personVisibleTo: persons.visibleToUserIds,
      orgVisibleId: organizations.id,
      orgName: organizations.name,
      orgOwnerId: organizations.ownerId,
      orgLevel: organizations.visibilityLevel,
      orgGroupId: organizations.visibilityGroupId,
      orgVisibleTo: organizations.visibleToUserIds,
    })
    .from(activities)
    .innerJoin(activityTypes, eq(activities.typeId, activityTypes.id))
    .leftJoin(users, eq(users.id, activities.assigneeId))
    .leftJoin(persons, and(eq(persons.id, activities.personId), isNull(persons.deletedAt)))
    .leftJoin(
      organizations,
      and(eq(organizations.id, activities.orgId), isNull(organizations.deletedAt)),
    )
    .where(and(eq(activities.leadId, leadId), isNull(activities.deletedAt)));
  const actor = sessionActor(session);
  const activityItems: CalendarActivity[] = [];
  for (const row of activityRows) {
    if (row.dueAt === null) continue;
    const personOk = linkedParentVisible(actor, "person", row.personVisibleId, {
      ownerId: row.personOwnerId,
      level: row.personLevel,
      groupId: row.personGroupId,
      visibleTo: row.personVisibleTo,
    });
    const orgOk = linkedParentVisible(actor, "organization", row.orgVisibleId, {
      ownerId: row.orgOwnerId,
      level: row.orgLevel,
      groupId: row.orgGroupId,
      visibleTo: row.orgVisibleTo,
    });
    activityItems.push({
      id: row.id,
      subject: row.subject,
      dueAt: row.dueAt,
      allDay: row.allDay,
      durationMinutes: row.durationMinutes,
      typeKey: row.typeKey,
      done: row.done,
      doneAt: row.doneAt,
      videoCallUrl: row.videoCallUrl,
      note: readableNote(row, personOk, orgOk),
      dealId: null,
      leadId,
      personId: personOk ? row.personVisibleId : null,
      personName: personOk ? row.personName : null,
      orgId: orgOk ? row.orgVisibleId : null,
      orgName: orgOk ? row.orgName : null,
      ownerName: row.ownerName,
    });
  }
  signal.throwIfAborted();

  const emailRows = await db
    .select({
      id: emailMessages.id,
      subject: emailMessages.subject,
      snippet: emailMessages.snippet,
      direction: emailMessages.direction,
      fromEmail: emailMessages.fromEmail,
      sentAt: emailMessages.sentAt,
    })
    .from(emailMessages)
    .innerJoin(emailThreads, eq(emailThreads.id, emailMessages.threadId))
    .where(and(eq(emailThreads.leadId, leadId), isNull(emailThreads.trashedAt)))
    .orderBy(desc(emailMessages.sentAt));
  signal.throwIfAborted();

  const changelog = await listChangeLogForViewer(db, session, "lead", leadId, signal);
  signal.throwIfAborted();

  return {
    items: buildHistoryTimeline(activityItems, changelog, noteItems),
    emails: emailRows,
  };
}
