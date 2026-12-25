import type { Db } from "@/db/client";
import { scheduleReminder } from "@/features/activities/reminders";
import { moveReminder } from "@/features/activities/rescheduleReminder";
import type { MeetingEvent } from "@/features/notifications/meeting";
import { causeOf } from "@/lib/causeOf";
import { untilAborted } from "@/lib/untilAborted";
import type { Booked } from "./bookingInsert";
import type { Cancelled } from "./manage";
import { notifyHost, notifyHostAndAssignee } from "./notifyHost";
import type { Rescheduled } from "./reschedule";

const FOLLOW_UP_TIMEOUT_MS = 3_000;

async function attempt(effect: string, run: (signal: AbortSignal) => Promise<void>) {
  const signal = AbortSignal.timeout(FOLLOW_UP_TIMEOUT_MS);
  try {
    await untilAborted(run(signal), signal);
  } catch (error) {
    console.error("public booking follow-up failed", { effect, cause: causeOf(error) });
  }
}

function notify(
  db: Db,
  event: MeetingEvent,
  { booking, activity }: Pick<Booked, "booking" | "activity">,
) {
  const send = event === "booked" ? notifyHost : notifyHostAndAssignee;
  return attempt("notify", (signal) => send(db, { event, booking, activity, signal }));
}

export async function afterBooked(db: Db, booked: Booked): Promise<void> {
  if (!booked.created) return;
  const { id, dueAt } = booked.activity;
  await Promise.all([
    attempt("reminder", (signal) => scheduleReminder(id, dueAt, signal)),
    notify(db, "booked", booked),
  ]);
}

export async function afterRescheduled(db: Db, moved: Rescheduled): Promise<void> {
  const { before, after, booking } = moved;
  if (before.dueAt?.getTime() === after.dueAt?.getTime()) return;
  await Promise.all([
    attempt("reminder", (signal) => moveReminder(before, after, signal)),
    notify(db, "rescheduled", { booking, activity: after }),
  ]);
}

export async function afterCancelled(db: Db, cancelled: Cancelled): Promise<void> {
  if (cancelled.changed) await notify(db, "cancelled", cancelled);
}
