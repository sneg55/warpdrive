import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { activities, deals, organizations, persons, pipelines } from "@/db/schema";
import { resolveActivityVisibility } from "@/features/activities/visibility";
import { toVisibleDeal } from "@/features/deals/dealAuth";
import type { Action } from "@/features/permissions/actions-meta";
import { can } from "@/features/permissions/can";
import type { PermSetUser } from "@/features/permissions/effective";
import { missingFlag } from "@/features/permissions/missingFlag";
import type { VisiblePersonOrOrg, VisibleRecord } from "@/features/permissions/types";
import type { Denial } from "@/types/denial";
import { canSeeEmailParent } from "./fileAuthz";

const LINKED_RECORD: Denial = { kind: "reason", reason: "linked_record" };

function editDenial(actor: PermSetUser, action: Action, record: VisibleRecord): Denial | null {
  if (can(actor, action, record)) return null;
  const flag = missingFlag(actor, action, record);
  return flag === null ? LINKED_RECORD : { kind: "flag", flag };
}

export async function canActorModifyParent(
  db: Db,
  actor: PermSetUser,
  entityType: string,
  entityId: string,
  signal: AbortSignal,
): Promise<boolean> {
  return (await modifyParentDenial(db, actor, entityType, entityId, signal)) === null;
}

export async function modifyParentDenial(
  db: Db,
  actor: PermSetUser,
  entityType: string,
  entityId: string,
  signal: AbortSignal,
): Promise<Denial | null> {
  signal.throwIfAborted();
  switch (entityType) {
    case "deal":
      return denialForDeal(db, actor, entityId, signal);
    case "person":
      return denialForPerson(db, actor, entityId, signal);
    case "organization":
      return denialForOrg(db, actor, entityId, signal);
    case "activity":
      return denialForActivity(db, actor, entityId, signal);
    case "email_message":
      return (await canSeeEmailParent(db, actor, entityId, signal)) ? null : LINKED_RECORD;
    default:
      return LINKED_RECORD;
  }
}

async function denialForDeal(
  db: Db,
  actor: PermSetUser,
  dealId: string,
  signal: AbortSignal,
): Promise<Denial | null> {
  const [row] = await db
    .select({ deal: deals, vg: pipelines.visibilityGroupId })
    .from(deals)
    .innerJoin(pipelines, eq(deals.pipelineId, pipelines.id))
    .where(and(eq(deals.id, dealId), isNull(deals.deletedAt), eq(pipelines.isArchived, false)));
  signal.throwIfAborted();
  if (row === undefined) return LINKED_RECORD;
  return editDenial(actor, "deal.edit", toVisibleDeal(row.deal, row.vg));
}

async function denialForPerson(
  db: Db,
  actor: PermSetUser,
  id: string,
  signal: AbortSignal,
): Promise<Denial | null> {
  const [row] = await db
    .select()
    .from(persons)
    .where(and(eq(persons.id, id), isNull(persons.deletedAt)));
  signal.throwIfAborted();
  if (row === undefined) return LINKED_RECORD;
  const rec: VisiblePersonOrOrg = {
    kind: "person",
    ownerId: row.ownerId,
    visibilityLevel: row.visibilityLevel,
    visibilityGroupId: row.visibilityGroupId ?? null,
    visibleToUserIds: row.visibleToUserIds,
  };
  return editDenial(actor, "contact.edit", rec);
}

async function denialForOrg(
  db: Db,
  actor: PermSetUser,
  id: string,
  signal: AbortSignal,
): Promise<Denial | null> {
  const [row] = await db
    .select()
    .from(organizations)
    .where(and(eq(organizations.id, id), isNull(organizations.deletedAt)));
  signal.throwIfAborted();
  if (row === undefined) return LINKED_RECORD;
  const rec: VisiblePersonOrOrg = {
    kind: "organization",
    ownerId: row.ownerId,
    visibilityLevel: row.visibilityLevel,
    visibilityGroupId: row.visibilityGroupId ?? null,
    visibleToUserIds: row.visibleToUserIds,
  };
  return editDenial(actor, "contact.edit", rec);
}

async function denialForActivity(
  db: Db,
  actor: PermSetUser,
  activityId: string,
  signal: AbortSignal,
): Promise<Denial | null> {
  const [activity] = await db
    .select()
    .from(activities)
    .where(and(eq(activities.id, activityId), isNull(activities.deletedAt)));
  signal.throwIfAborted();
  if (activity === undefined) return LINKED_RECORD;
  const vis = await resolveActivityVisibility(db, activity, signal);
  if (vis === null) return LINKED_RECORD;
  return editDenial(actor, "activity.edit", vis);
}
