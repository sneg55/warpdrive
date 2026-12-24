import { zonedDayNumber } from "@/lib/zonedDay";

export type NextActivityState = "none" | "overdue" | "today" | "upcoming";

export function nextActivityState(
  at: Date | string | null,
  now: Date,
  zone: string,
): NextActivityState {
  if (at === null) return "none";
  const daysAhead = zonedDayNumber(new Date(at), zone) - zonedDayNumber(now, zone);
  if (daysAhead < 0) return "overdue";
  return daysAhead === 0 ? "today" : "upcoming";
}
