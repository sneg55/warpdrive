import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { activities, activityTypes, deals, organizations, persons } from "@/db/schema";
import { resolveActivityVisibility } from "@/features/activities/visibility";
import { canActorAccessParent } from "@/features/files/fileAuthz";
import { canSee } from "@/features/permissions/canSee";
import type { AuthUser } from "@/features/permissions/types";
import type { EmailActivityFacts } from "@/types/notificationEmail";

async function visibleName(
  db: Db,
  recipient: AuthUser,
  kind: "deal" | "person" | "organization",
  id: string | null,
  signal: AbortSignal,
): Promise<string | null> {
  if (id === null) return null;
  if (!(await canActorAccessParent(db, recipient, kind, id, signal))) return null;
  const [row] =
    kind === "deal"
      ? await db.select({ name: deals.title }).from(deals).where(eq(deals.id, id))
      : kind === "person"
        ? await db.select({ name: persons.name }).from(persons).where(eq(persons.id, id))
        : await db
            .select({ name: organizations.name })
            .from(organizations)
            .where(eq(organizations.id, id));
  signal.throwIfAborted();
  return row?.name ?? null;
}

export async function loadActivityFacts(
  db: Db,
  recipient: AuthUser,
  activityId: string,
  signal: AbortSignal,
): Promise<EmailActivityFacts | null> {
  const [row] = await db
    .select({ activity: activities, typeName: activityTypes.name })
    .from(activities)
    .leftJoin(activityTypes, eq(activityTypes.id, activities.typeId))
    .where(and(eq(activities.id, activityId), isNull(activities.deletedAt)));
  signal.throwIfAborted();
  if (row === undefined) return null;
  const a = row.activity;
  const visibility = await resolveActivityVisibility(db, a, signal);
  if (visibility === null || !canSee(recipient, visibility)) return null;
  return {
    typeName: row.typeName,
    subject: a.subject,
    dueAt: a.dueAt,
    allDay: a.allDay,
    location: a.location,
    note: a.notePlain,
    dealTitle: await visibleName(db, recipient, "deal", a.dealId, signal),
    personName: await visibleName(db, recipient, "person", a.personId, signal),
    orgName: await visibleName(db, recipient, "organization", a.orgId, signal),
  };
}
