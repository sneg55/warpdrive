import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import {
  type Activity,
  activities,
  activityGuests,
  activityParticipants,
  activityTypes,
  deals,
} from "@/db/schema";
import { sanitizeAuthorHtml } from "@/features/email/sanitizeHtml";
import { can } from "@/features/permissions/can";
import { canSee } from "@/features/permissions/canSee";
import { permDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import { assertReferenceVisible } from "@/features/permissions/referenceCheck";
import {
  assertBookedMeetingKeepsTime,
  onActivityUpdated,
} from "@/features/scheduling/activityHooks";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { err, ok, type Result } from "@/types/result";
import { donePatch } from "./activityDone";
import { recomputeDealsActivityDates } from "./nextActivity";
import { rescheduleReminderAfterEdit } from "./rescheduleReminder";
import { lengthToNewEnd, resolveEndAt } from "./resolveEndAt";
import { type ActivityUpdateInput, activityUpdateInput } from "./schemas";
import { resolveActivityVisibility } from "./visibility";

type ParsedUpdate = z.infer<typeof activityUpdateInput>;

function toVisibilitySession(actor: PermSetUser) {
  return {
    userId: actor.id,
    isActive: actor.isActive,
    sessionLive: true,
    isAdmin: actor.type === "admin",
    visibilityGroupIds: Array.from(actor.groupIds),
    managedUserIds: Array.from(actor.managedUserIds ?? []),
  };
}

export async function assertTypeActive(
  tx: DbOrTx,
  typeId: string,
  signal: AbortSignal,
): Promise<Result<undefined, AppError>> {
  const [row] = await tx
    .select({ archivedAt: activityTypes.archivedAt })
    .from(activityTypes)
    .where(eq(activityTypes.id, typeId));
  signal.throwIfAborted();
  if (row === undefined || row.archivedAt !== null) {
    return err(
      new AppError(ERROR_IDS.ACTIVITY_TYPE_INVALID, "activity type not found or archived", {
        typeId,
      }),
    );
  }
  return ok(undefined);
}

const PASS_THROUGH_KEYS = [
  "subject",
  "typeId",
  "priority",
  "durationMinutes",
  "location",
  "assigneeId",
  "videoCallUrl",
  "dealId",
  "personId",
  "orgId",
] as const;

function buildPatch(
  current: Activity,
  input: ParsedUpdate,
): Partial<typeof activities.$inferInsert> {
  const patch: Partial<typeof activities.$inferInsert> = {};
  const sink = patch as Record<string, unknown>;
  for (const key of PASS_THROUGH_KEYS) {
    if (input[key] !== undefined) sink[key] = input[key];
  }
  if (input.dueAt !== undefined) {
    patch.dueAt = input.dueAt === null ? null : new Date(input.dueAt);
    patch.allDay = input.dueAt !== null && (input.allDay ?? false);
  } else if (input.allDay !== undefined) {
    patch.allDay = input.allDay;
  }
  const endAt = resolveEndAt(current, input);
  if (endAt !== undefined) patch.endAt = endAt;
  const length = lengthToNewEnd(current, input);
  if (length !== undefined) patch.durationMinutes = length;
  if (input.note !== undefined) {
    patch.note = input.note === null ? null : sanitizeAuthorHtml(input.note);
  }
  return patch;
}

type RefKind = "deal" | "person" | "organization" | "user";

function patchReferences(input: ParsedUpdate): Array<{ kind: RefKind; id: string }> {
  const refs: Array<{ kind: RefKind; id: string }> = [];
  const singles: Array<[RefKind, string | null | undefined]> = [
    ["deal", input.dealId],
    ["person", input.personId],
    ["organization", input.orgId],
    ["user", input.assigneeId],
  ];
  for (const [kind, id] of singles) {
    if (id !== null && id !== undefined) refs.push({ kind, id });
  }
  for (const gid of input.guestPersonIds ?? []) refs.push({ kind: "person", id: gid });
  for (const uid of input.participantUserIds ?? []) refs.push({ kind: "user", id: uid });
  return refs;
}

async function assertPatchRefsVisible(
  tx: DbOrTx,
  actor: PermSetUser,
  input: ParsedUpdate,
  signal: AbortSignal,
): Promise<Result<undefined, AppError>> {
  if (input.typeId !== undefined) {
    const typeCheck = await assertTypeActive(tx, input.typeId, signal);
    if (!typeCheck.ok) return typeCheck;
  }
  const refActor = toVisibilitySession(actor);
  for (const ref of patchReferences(input)) {
    const refCheck = await assertReferenceVisible(tx, refActor, ref, signal);
    if (!refCheck.ok) return refCheck;
  }
  return ok(undefined);
}

function assertUpdateEndOrder(current: Activity, input: ParsedUpdate): Result<undefined, AppError> {
  const start = input.dueAt !== undefined ? toDate(input.dueAt) : current.dueAt;
  const resolved = resolveEndAt(current, input);
  const end = resolved === undefined ? current.endAt : resolved;
  if (start === null || end === null) return ok(undefined);
  if (end.getTime() < start.getTime()) {
    return err(
      new AppError(ERROR_IDS.ACTIVITY_END_BEFORE_START, "activity end is before its start", {
        id: current.id,
      }),
    );
  }
  return ok(undefined);
}

function toDate(iso: string | null): Date | null {
  return iso === null ? null : new Date(iso);
}

export async function updateActivity(
  db: Db,
  actor: PermSetUser,
  raw: ActivityUpdateInput,
  signal: AbortSignal,
): Promise<Result<Activity, AppError>> {
  const parsed = activityUpdateInput.safeParse(raw);
  if (!parsed.success) {
    return err(
      new AppError(ERROR_IDS.ACTIVITY_UPDATE_INPUT_INVALID, "activity update input invalid", {
        issues: parsed.error.issues,
      }),
    );
  }
  const input = parsed.data;

  const saved = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(activities)
      .where(and(eq(activities.id, input.id), isNull(activities.deletedAt)))
      .for("update");

    if (current === undefined) {
      return err(
        new AppError(ERROR_IDS.ACTIVITY_NOT_FOUND, "activity not found", { id: input.id }),
      );
    }

    const vis = await resolveActivityVisibility(tx, current, signal);

    if (vis === null || !canSee(actor, vis)) {
      return err(
        new AppError(ERROR_IDS.ACTIVITY_NOT_FOUND, "activity not found", { id: input.id }),
      );
    }

    if (!can(actor, "activity.edit", vis)) {
      return err(permDenied(actor, "activity.edit", vis, { id: input.id }));
    }

    const refsOk = await assertPatchRefsVisible(tx, actor, input, signal);
    if (!refsOk.ok) return refsOk;

    const orderOk = assertUpdateEndOrder(current, input);
    if (!orderOk.ok) return orderOk;

    const archivedOk = await assertRelinkDealNotArchived(tx, current, input, signal);
    if (!archivedOk.ok) return archivedOk;

    const completion = donePatch(actor, current, vis, input.done);
    if (!completion.ok) return completion;
    const patch = { ...buildPatch(current, input), ...completion.value };
    const timeOk = await assertBookedMeetingKeepsTime(tx, current, patch, signal);
    if (!timeOk.ok) return timeOk;

    let row = current;
    if (Object.keys(patch).length > 0) {
      const [updated] = await tx
        .update(activities)
        .set(patch)
        .where(eq(activities.id, input.id))
        .returning();
      if (updated === undefined) {
        return err(
          new AppError(ERROR_IDS.DB_INSERT_FAILED, "activity update returned no rows", {}),
        );
      }
      row = updated;
    }

    await reconcileGuestsAndParticipants(tx, row.id, input);

    const affectedDeals = new Set<string>();
    if (row.dealId !== null) affectedDeals.add(row.dealId);
    if (current.dealId !== null && current.dealId !== row.dealId) affectedDeals.add(current.dealId);
    await recomputeDealsActivityDates(tx, affectedDeals, signal);
    await onActivityUpdated(tx, current, row, signal);

    return ok({ before: current, after: row });
  });
  if (!saved.ok) return saved;

  const { before, after } = saved.value;
  await rescheduleReminderAfterEdit(actor.id, before, after, signal);
  return ok(after);
}

async function assertRelinkDealNotArchived(
  tx: DbOrTx,
  current: Activity,
  input: ParsedUpdate,
  signal: AbortSignal,
): Promise<Result<undefined, AppError>> {
  if (input.dealId == null || input.dealId === current.dealId) return ok(undefined);
  const [dealRow] = await tx
    .select({ archivedAt: deals.archivedAt })
    .from(deals)
    .where(eq(deals.id, input.dealId));
  signal.throwIfAborted();
  if (dealRow?.archivedAt != null) {
    return err(
      new AppError(
        ERROR_IDS.DEAL_ARCHIVED_NO_ACTIVITY,
        "Cannot add an activity to an archived deal",
        { dealId: input.dealId },
      ),
    );
  }
  return ok(undefined);
}

async function reconcileGuestsAndParticipants(
  tx: DbOrTx,
  activityId: string,
  input: ParsedUpdate,
): Promise<void> {
  if (input.guestPersonIds !== undefined) {
    await tx.delete(activityGuests).where(eq(activityGuests.activityId, activityId));
    if (input.guestPersonIds.length > 0) {
      await tx
        .insert(activityGuests)
        .values(input.guestPersonIds.map((personId) => ({ activityId, personId })));
    }
  }
  if (input.participantUserIds !== undefined) {
    await tx.delete(activityParticipants).where(eq(activityParticipants.activityId, activityId));
    if (input.participantUserIds.length > 0) {
      await tx
        .insert(activityParticipants)
        .values(input.participantUserIds.map((userId) => ({ activityId, userId })));
    }
  }
}
