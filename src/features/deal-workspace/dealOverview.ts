import { calendarDaysBetween } from "@/lib/calendarDays";

export interface DealOverview {
  ageDays: number;
  inactiveDays: number;
}

export function dealOverview(
  createdAt: Date,
  lastActivityAt: Date | null,
  now: Date,
  zone: string,
): DealOverview {
  const ageDays = Math.max(0, calendarDaysBetween(createdAt, now, zone));
  const since = lastActivityAt ?? createdAt;
  const inactiveDays = Math.max(0, calendarDaysBetween(since, now, zone));
  return { ageDays, inactiveDays };
}
