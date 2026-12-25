import type { AppError } from "@/constants/errorIds";
import type { Activity } from "@/db/schema";
import { can } from "@/features/permissions/can";
import { reasonDenied } from "@/features/permissions/denial";
import type { PermSetUser } from "@/features/permissions/effective";
import type { VisibleRecord } from "@/features/permissions/types";
import { err, ok, type Result } from "@/types/result";

type DoneColumns = Pick<Activity, "done" | "doneAt">;

export function doneColumns(done: boolean): DoneColumns {
  return { done, doneAt: done ? new Date() : null };
}

export function donePatch(
  actor: PermSetUser,
  current: Activity,
  visibility: VisibleRecord,
  done: boolean | undefined,
): Result<Partial<DoneColumns>, AppError> {
  if (done === undefined || done === current.done) return ok({});
  if (!can(actor, "activity.complete", visibility)) {
    return err(reasonDenied("activity_completer", { id: current.id }));
  }
  return ok(doneColumns(done));
}
