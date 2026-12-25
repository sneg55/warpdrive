import { eq } from "drizzle-orm";
import { AppError, ERROR_IDS, type ErrorId } from "@/constants/errorIds";
import type { Db } from "@/db/client";
import { activities, notifications, schedulingBookings } from "@/db/schema";
import { err, ok } from "@/types/result";
import { signal } from "../linkFixtures.test-helpers";
import { bookedMeeting, rows } from "../manageFixtures.test-helpers";
import type { SchedulingDeps } from "../offered";
import type { CalendarClient } from "./client";
import { reconcileBooking } from "./reconcile";

export async function syncMeeting(
  db: Db,
  typeId: string,
  patch: Parameters<typeof bookedMeeting>[2] = {},
) {
  const made = await bookedMeeting(db, typeId, patch);
  const waits: number[] = [];
  const deps: SchedulingDeps = {
    ...made.deps,
    wait: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
  };
  const id = made.booking.id;
  made.calendar.calls.length = 0;
  const now = () => rows(db, id);
  const revision = async () => (await now()).booking.googleRevision;
  return {
    ...made,
    deps,
    waits,
    id,
    eventId: made.booking.googleEventId,
    revision,
    reconcile: async (finalAttempt = false, using: SchedulingDeps = deps, on = signal) => {
      const job = { bookingId: id, revision: await revision(), finalAttempt };
      return reconcileBooking(db, using, job, on);
    },
    now,
  };
}

export function withClient(deps: SchedulingDeps, client: CalendarClient): SchedulingDeps {
  return { ...deps, resolveCalendar: () => Promise.resolve(ok(client)) };
}

export function calendarError(id: ErrorId): AppError {
  return new AppError(id, "forced by the test");
}

export function failing(deps: SchedulingDeps, id: ErrorId): SchedulingDeps {
  return { ...deps, resolveCalendar: () => Promise.resolve(err(calendarError(id))) };
}

export const unavailable = () => calendarError(ERROR_IDS.SCHED_CALENDAR_UNAVAILABLE);

export async function moveMeeting(db: Db, activityId: string, start: string) {
  await db
    .update(activities)
    .set({ dueAt: new Date(start), endAt: null })
    .where(eq(activities.id, activityId));
}

export async function cancel(db: Db, bookingId: string) {
  await db
    .update(schedulingBookings)
    .set({ status: "cancelled", cancelledBy: "invitee", googleStatus: "pending" })
    .where(eq(schedulingBookings.id, bookingId));
}

export async function notificationsOf(db: Db, userId: string) {
  return db.select().from(notifications).where(eq(notifications.userId, userId));
}
