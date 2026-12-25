import { and, eq, getTableColumns, isNull } from "drizzle-orm";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { schedulingLinks, schedulingShares } from "@/db/schema";
import type { SchedulingLink, SchedulingShare } from "@/db/schema/scheduling";
import { can } from "@/features/permissions/can";
import { type HydratedActor, hydrateActor } from "@/server/hydrateActor";
import { err, ok, type Result } from "@/types/result";
import { isSchedulerOn } from "./companySwitch";

export interface PublicLink {
  share: SchedulingShare;
  link: SchedulingLink;
  host: HydratedActor;
}

export function linkUnavailable() {
  return err(new AppError(ERROR_IDS.SCHED_UNAVAILABLE, "booking link is unavailable"));
}

export async function loadPublicLink(
  db: Db,
  token: string,
  signal: AbortSignal,
): Promise<Result<PublicLink, AppError>> {
  if (!(await isSchedulerOn(db, signal))) return linkUnavailable();
  const [found] = await db
    .select({
      share: getTableColumns(schedulingShares),
      link: getTableColumns(schedulingLinks),
    })
    .from(schedulingShares)
    .innerJoin(schedulingLinks, eq(schedulingLinks.id, schedulingShares.linkId))
    .where(and(eq(schedulingShares.token, token), isNull(schedulingLinks.deletedAt)));
  signal.throwIfAborted();
  if (found === undefined) return linkUnavailable();
  const host = await hydrateActor(db, found.link.ownerId, signal);
  if (host === null || !can(host, "activity.create")) return linkUnavailable();
  return ok({ ...found, host });
}
