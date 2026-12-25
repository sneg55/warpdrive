import { and, eq, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { activities } from "@/db/schema";
import { can } from "@/features/permissions/can";
import { canSee } from "@/features/permissions/canSee";
import { permDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import { hostsBookedMeeting, onActivityDeleted } from "@/features/scheduling/activityHooks";
import { err, ok, type Result } from "@/types/result";
import { recomputeDealActivityDates } from "./nextActivity";
import { resolveActivityVisibility } from "./visibility";

export async function deleteActivity(
  db: Db,
  actor: PermSetUser,
  id: string,
  signal: AbortSignal,
): Promise<Result<{ id: string }, AppError>> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(activities)
      .where(and(eq(activities.id, id), isNull(activities.deletedAt)))
      .for("update");

    if (current === undefined) {
      return err(new AppError(ERROR_IDS.ACTIVITY_NOT_FOUND, "activity not found", { id }));
    }

    const vis = await resolveActivityVisibility(tx, current, signal);

    if (vis === null || !canSee(actor, vis)) {
      return err(new AppError(ERROR_IDS.ACTIVITY_NOT_FOUND, "activity not found", { id }));
    }

    const mayDelete =
      can(actor, "activity.delete", vis) || (await hostsBookedMeeting(tx, actor, id, signal));
    if (!mayDelete) {
      return err(permDenied(actor, "activity.delete", vis, { id }));
    }

    const [row] = await tx
      .update(activities)
      .set({ deletedAt: new Date() })
      .where(eq(activities.id, id))
      .returning();

    if (row === undefined) {
      return err(new AppError(ERROR_IDS.DB_INSERT_FAILED, "activity delete returned no rows", {}));
    }

    if (row.dealId !== null) {
      await recomputeDealActivityDates(tx, row.dealId, signal);
    }
    await onActivityDeleted(tx, row.id, signal);

    return ok({ id: row.id });
  });
}
