import { zonedDayNumber } from "@/lib/zonedDay";

export function isActivityOverdue(
  dueAt: Date | null,
  allDay: boolean,
  done: boolean,
  now: Date,
  zone: string,
): boolean {
  if (done || dueAt === null) return false;
  if (!allDay) return dueAt < now;
  return zonedDayNumber(dueAt, zone) < zonedDayNumber(now, zone);
}
