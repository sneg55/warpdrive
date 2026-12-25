import { eq } from "drizzle-orm";
import type { AppError } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { type Activity, activities } from "@/db/schema";
import type { SchedulingBooking } from "@/db/schema/scheduling";
import { recomputeDealActivityDates } from "@/features/activities/nextActivity";
import { resolveEndAt } from "@/features/activities/resolveEndAt";
import type { DbOrTx } from "@/server/realtime/channelVersions";
import { ok, type Result } from "@/types/result";
import { parseStart } from "./bookingRequest";
import { covers, currentLink, slotRequestFor, slotTaken } from "./bookingTransaction";
import { isSchedulerOn } from "./companySwitch";
import { queueGoogleChange } from "./google/enqueue";
import {
  acceptsReschedule,
  loadManagedBooking,
  lockManagedRows,
  type ManagedBooking,
  type ManagedRows,
  rescheduleRefusal,
} from "./managedBooking";
import { meetingInterval, meetingMinutes } from "./meetingInterval";
import { busyWindow, googleTimes, lockHost, type SchedulingDeps, slotsAgainst } from "./offered";
import { linkUnavailable } from "./publicLink";
import type { Interval } from "./slots";

type ViewContext = Pick<ManagedBooking, "link" | "host" | "hostName" | "schedulerOn">;

export interface Rescheduled {
  before: Activity;
  after: Activity;
  booking: SchedulingBooking;
}

interface Move {
  seen: ManagedRows;
  linkId: string;
  start: Date;
  own: Interval;
  google: Interval[];
  asked: Interval;
  now: () => Date;
}

function unmoved({ activity, booking }: ManagedRows) {
  return ok({ before: activity, after: activity, booking });
}

function sameInterval(a: Interval, b: Interval): boolean {
  return a.start.getTime() === b.start.getTime() && a.end.getTime() === b.end.getTime();
}

async function writeMove(
  tx: DbOrTx,
  rows: ManagedRows,
  start: Date,
  signal: AbortSignal,
): Promise<Result<Rescheduled, AppError>> {
  const before = rows.activity;
  const endAt = resolveEndAt(before, { dueAt: start.toISOString() });
  await tx.update(activities).set({ dueAt: start, endAt }).where(eq(activities.id, before.id));
  signal.throwIfAborted();
  if (before.dealId !== null) await recomputeDealActivityDates(tx, before.dealId, signal);
  await queueGoogleChange(tx, rows.booking.id, signal);
  const moved = await lockManagedRows(tx, rows, signal);
  return ok({ before, after: moved.activity, booking: moved.booking });
}

async function moveInTransaction(
  tx: DbOrTx,
  { seen, linkId, start, own, google, asked, now }: Move,
  signal: AbortSignal,
): Promise<Result<Rescheduled, AppError>> {
  const { hostId } = seen.booking;
  await lockHost(tx, hostId);
  signal.throwIfAborted();
  const rows = await lockManagedRows(tx, seen, signal);
  const at = now();
  const refused = rescheduleRefusal(rows, at);
  if (refused !== null) return refused;
  if (rows.activity.dueAt?.getTime() === start.getTime()) return unmoved(rows);
  const link = await currentLink(tx, linkId, signal);
  if (link === undefined || !(await isSchedulerOn(tx, signal))) return linkUnavailable();
  const current = meetingInterval(rows.activity, rows.booking);
  if (!sameInterval(current, own)) return slotTaken();
  const wanted = {
    ...slotRequestFor(link, hostId, start),
    durationMinutes: meetingMinutes(current),
  };
  if (!covers(asked, busyWindow(wanted))) return slotTaken();
  const excludeActivityId = rows.activity.id;
  const slots = await slotsAgainst(tx, { ...wanted, google, now: at, excludeActivityId }, signal);
  if (!slots.some((slot) => slot.getTime() === start.getTime())) return slotTaken();
  return writeMove(tx, rows, start, signal);
}

async function move(
  db: Db,
  deps: SchedulingDeps,
  found: ManagedBooking,
  start: Date,
  signal: AbortSignal,
): Promise<Result<Rescheduled, AppError>> {
  const { booking, activity, link } = found;
  const refused = rescheduleRefusal(found, deps.now());
  if (refused !== null) return refused;
  if (activity.dueAt?.getTime() === start.getTime()) return unmoved(found);
  if (!acceptsReschedule(found)) return linkUnavailable();
  const own = meetingInterval(activity, booking);
  const slot = {
    ...slotRequestFor(link, booking.hostId, start),
    durationMinutes: meetingMinutes(own),
  };
  const excluded = { activityId: activity.id, interval: own };
  const google = await googleTimes(deps, { ...slot, own: excluded, fresh: true }, signal);
  if (!google.ok) return google;
  const attempt = {
    seen: { booking, activity },
    linkId: link.id,
    start,
    own,
    google: google.value,
    asked: busyWindow(slot),
    now: deps.now,
  };
  return db.transaction((tx) => moveInTransaction(tx, attempt, signal));
}

export async function rescheduleBooking(
  db: Db,
  deps: SchedulingDeps,
  a: { manageToken: string; start: string },
  signal: AbortSignal,
): Promise<Result<Rescheduled & ViewContext, AppError>> {
  signal.throwIfAborted();
  const parsed = parseStart(a.start);
  if (!parsed.ok) return parsed;
  const found = await loadManagedBooking(db, a.manageToken, signal);
  if (!found.ok) return found;
  const moved = await move(db, deps, found.value, parsed.value, signal);
  if (!moved.ok) return moved;
  const { link, host, hostName, schedulerOn } = found.value;
  return ok({ ...moved.value, link, host, hostName, schedulerOn });
}
