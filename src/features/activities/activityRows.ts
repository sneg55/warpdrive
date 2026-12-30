import { and, asc, desc, eq, isNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { VisibilityLevel } from "@/constants/visibility";
import type { Db } from "@/db/client";
import { activities, activityTypes, users } from "@/db/schema";
import { deals } from "@/db/schema/deals";
import { leads } from "@/db/schema/leads";
import { organizations } from "@/db/schema/organizations";
import { persons } from "@/db/schema/persons";
import { pipelines } from "@/db/schema/pipelines";
import { canSee } from "@/features/permissions/canSee";
import type { PermSetUser } from "@/features/permissions/effective";
import { FALLBACK_ZONE } from "@/lib/localDayRange";
import { assertNever } from "@/types/result";
import { activityFilterPredicates } from "./activityFilterPredicates";
import { buildActivityVisibility } from "./activityVisibility";
import { linkedParentVisible } from "./parentLinkVisibility";
import type { ActivityListFilter, ActivitySort, ActivitySortField } from "./schemas";
import { loadParentlessParticipants } from "./visibility";

const assigneeUser = alias(users, "assignee_user");
const ownerUser = alias(users, "owner_user");

export interface ActivityTableRow {
  id: string;
  subject: string;
  typeKey: string;
  priority: string | null;
  done: boolean;
  dueAtIso: string | null;
  allDay: boolean;
  durationMinutes: number | null;
  location: string | null;
  assigneeId: string;
  assigneeName: string;
  assigneeAvatarUrl: string | null;
  ownerName: string;
  dealId: string | null;
  dealTitle: string | null;
  leadId: string | null;
  leadTitle: string | null;
  personId: string | null;
  personName: string | null;
  personEmail: string | null;
  personPhone: string | null;
  orgId: string | null;
  orgName: string | null;
}

type Point = { value: string; primary?: boolean };

function primaryPoint(points: Point[] | null): string | null {
  if (points === null || points.length === 0) return null;
  return (points.find((p) => p.primary === true) ?? points[0])?.value ?? null;
}

interface LinkGateColumns {
  leadVisibleId: string | null;
  leadOwnerId: string | null;
  leadLevel: VisibilityLevel | null;
  leadGroupId: string | null;
  leadVisibleTo: string[] | null;
  personVisibleId: string | null;
  personOwnerId: string | null;
  personLevel: VisibilityLevel | null;
  personGroupId: string | null;
  personVisibleTo: string[] | null;
  orgVisibleId: string | null;
  orgOwnerId: string | null;
  orgLevel: VisibilityLevel | null;
  orgGroupId: string | null;
  orgVisibleTo: string[] | null;
}

interface LinkGates {
  leadOk: boolean;
  personOk: boolean;
  orgOk: boolean;
}

function linkGates(actor: PermSetUser, row: LinkGateColumns): LinkGates {
  return {
    leadOk: linkedParentVisible(actor, "lead", row.leadVisibleId, {
      ownerId: row.leadOwnerId,
      level: row.leadLevel,
      groupId: row.leadGroupId,
      visibleTo: row.leadVisibleTo,
    }),
    personOk: linkedParentVisible(actor, "person", row.personVisibleId, {
      ownerId: row.personOwnerId,
      level: row.personLevel,
      groupId: row.personGroupId,
      visibleTo: row.personVisibleTo,
    }),
    orgOk: linkedParentVisible(actor, "organization", row.orgVisibleId, {
      ownerId: row.orgOwnerId,
      level: row.orgLevel,
      groupId: row.orgGroupId,
      visibleTo: row.orgVisibleTo,
    }),
  };
}

function activitySortColumn(field: ActivitySortField): SQL {
  switch (field) {
    case "subject":
      return sql`${activities.subject}`;
    case "dueAtIso":
      return sql`${activities.dueAt}`;
    case "priority":
      return sql`${activities.priority}`;
    case "duration":
      return sql`${activities.durationMinutes}`;
    default:
      return assertNever(field);
  }
}

export async function listActivityRows(
  db: Db,
  actor: PermSetUser,
  filter: ActivityListFilter,
  signal: AbortSignal,
  sort?: ActivitySort,
  timeZone: string = FALLBACK_ZONE,
): Promise<ActivityTableRow[]> {
  signal.throwIfAborted();
  const direction = sort === undefined || sort.dir === "asc" ? asc : desc;
  const orderColumn =
    sort === undefined ? sql`${activities.dueAt}` : activitySortColumn(sort.field);
  const rows = await db
    .select({
      id: activities.id,
      subject: activities.subject,
      dueAt: activities.dueAt,
      allDay: activities.allDay,
      done: activities.done,
      durationMinutes: activities.durationMinutes,
      location: activities.location,
      assigneeId: activities.assigneeId,
      assigneeName: assigneeUser.name,
      assigneeAvatarUrl: assigneeUser.avatarUrl,
      ownerName: ownerUser.name,
      typeKey: activityTypes.key,
      priority: activities.priority,
      dealId: activities.dealId,
      personId: activities.personId,
      orgId: activities.orgId,
      dealTitle: deals.title,
      leadVisibleId: leads.id,
      leadTitle: leads.title,
      leadOwnerId: leads.ownerId,
      leadLevel: leads.visibilityLevel,
      leadGroupId: leads.visibilityGroupId,
      leadVisibleTo: leads.visibleToUserIds,
      dealOwnerId: deals.ownerId,
      dealLevel: deals.visibilityLevel,
      dealGroupId: deals.visibilityGroupId,
      dealVisibleTo: deals.visibleToUserIds,
      pipelineVg: pipelines.visibilityGroupId,
      pipelineArchived: pipelines.isArchived,
      personVisibleId: persons.id,
      orgVisibleId: organizations.id,
      personName: persons.name,
      personEmail: persons.primaryEmail,
      personPhones: persons.phones,
      personOwnerId: persons.ownerId,
      personLevel: persons.visibilityLevel,
      personGroupId: persons.visibilityGroupId,
      personVisibleTo: persons.visibleToUserIds,
      orgName: organizations.name,
      orgOwnerId: organizations.ownerId,
      orgLevel: organizations.visibilityLevel,
      orgGroupId: organizations.visibilityGroupId,
      orgVisibleTo: organizations.visibleToUserIds,
    })
    .from(activities)
    .innerJoin(activityTypes, eq(activities.typeId, activityTypes.id))
    .leftJoin(deals, and(eq(deals.id, activities.dealId), isNull(deals.deletedAt)))
    .leftJoin(pipelines, eq(pipelines.id, deals.pipelineId))
    .leftJoin(leads, and(eq(leads.id, activities.leadId), isNull(leads.deletedAt)))
    .leftJoin(persons, and(eq(persons.id, activities.personId), isNull(persons.deletedAt)))
    .leftJoin(
      organizations,
      and(eq(organizations.id, activities.orgId), isNull(organizations.deletedAt)),
    )
    .leftJoin(assigneeUser, eq(assigneeUser.id, activities.assigneeId))
    .leftJoin(ownerUser, eq(ownerUser.id, activities.ownerId))
    .where(and(...activityFilterPredicates(filter, timeZone)))
    .orderBy(direction(orderColumn), asc(activities.id));
  signal.throwIfAborted();

  const participantsByActivity = await loadParentlessParticipants(db, rows, signal);

  const out: ActivityTableRow[] = [];
  for (const row of rows) {
    const vis = buildActivityVisibility(row, participantsByActivity.get(row.id) ?? []);
    if (vis === null || !canSee(actor, vis)) continue;
    out.push(toTableRow(row, linkGates(actor, row)));
  }
  return out;
}

type JoinedRow = LinkGateColumns & {
  id: string;
  subject: string;
  typeKey: string;
  priority: string | null;
  done: boolean;
  dueAt: Date | null;
  allDay: boolean;
  durationMinutes: number | null;
  location: string | null;
  assigneeId: string;
  assigneeName: string | null;
  assigneeAvatarUrl: string | null;
  ownerName: string | null;
  dealId: string | null;
  dealTitle: string | null;
  leadTitle: string | null;
  personName: string | null;
  personEmail: string | null;
  personPhones: Point[] | null;
  orgName: string | null;
};

function toTableRow(row: JoinedRow, gates: LinkGates): ActivityTableRow {
  return {
    id: row.id,
    subject: row.subject,
    typeKey: row.typeKey,
    priority: row.priority,
    done: row.done,
    dueAtIso: row.dueAt === null ? null : row.dueAt.toISOString(),
    allDay: row.allDay,
    durationMinutes: row.durationMinutes,
    location: row.location,
    assigneeId: row.assigneeId,
    assigneeName: row.assigneeName ?? "",
    assigneeAvatarUrl: row.assigneeAvatarUrl,
    ownerName: row.ownerName ?? "",
    dealId: row.dealId,
    dealTitle: row.dealTitle,
    leadId: gates.leadOk ? row.leadVisibleId : null,
    leadTitle: gates.leadOk ? row.leadTitle : null,
    personId: gates.personOk ? row.personVisibleId : null,
    personName: gates.personOk ? row.personName : null,
    personEmail: gates.personOk ? row.personEmail : null,
    personPhone: gates.personOk ? primaryPoint(row.personPhones) : null,
    orgId: gates.orgOk ? row.orgVisibleId : null,
    orgName: gates.orgOk ? row.orgName : null,
  };
}
