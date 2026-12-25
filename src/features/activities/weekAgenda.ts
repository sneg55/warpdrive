import { zonedMinuteOfDay, zonedYmd } from "@/lib/zonedDay";
import type { CalendarActivity } from "./calendar";

const MS_PER_MINUTE = 60_000;
const DAY_START_HOUR = 0;
const DAY_END_HOUR = 24;
export const HOUR_HEIGHT_PX = 48;
const MIN_HEIGHT_PX = HOUR_HEIGHT_PX / 2;

export const HOURS: number[] = Array.from(
  { length: DAY_END_HOUR - DAY_START_HOUR },
  (_, i) => DAY_START_HOUR + i,
);

export const AGENDA_GRID_COLS = "3.25rem repeat(7, minmax(0, 1fr))";
export const AGENDA_GUTTER_WIDTH = "3.25rem";

export function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00`;
}

function endOf(a: CalendarActivity): Date {
  const start = a.dueAt.getTime();
  const end = a.endAt?.getTime() ?? start + (a.durationMinutes ?? 0) * MS_PER_MINUTE;
  return new Date(Math.max(start, end));
}

function lastDayOf(a: CalendarActivity, zone: string): string {
  if (a.allDay) return zonedYmd(a.endAt ?? a.dueAt, zone);
  const lastInstant = Math.max(a.dueAt.getTime(), endOf(a).getTime() - 1);
  return zonedYmd(new Date(lastInstant), zone);
}

export function endsOnItsFirstDay(a: CalendarActivity, zone: string): boolean {
  return lastDayOf(a, zone) === zonedYmd(a.dueAt, zone);
}

export function placeBlock(
  a: CalendarActivity,
  dayIso: string,
  zone: string,
): { topPx: number; heightPx: number } {
  const end = endOf(a);
  const from = zonedYmd(a.dueAt, zone) === dayIso ? zonedMinuteOfDay(a.dueAt, zone) : 0;
  const to = zonedYmd(end, zone) === dayIso ? zonedMinuteOfDay(end, zone) : DAY_END_HOUR * 60;
  return {
    topPx: (from / 60) * HOUR_HEIGHT_PX,
    heightPx: Math.max(((to - from) / 60) * HOUR_HEIGHT_PX, MIN_HEIGHT_PX),
  };
}

export function slotDateTime(dayIso: string, hour: number): { date: string; time: string } {
  return { date: dayIso, time: `${String(hour).padStart(2, "0")}:00` };
}

export function groupByZonedDay(
  activities: CalendarActivity[],
  dayIsos: string[],
  zone: string,
): Map<string, CalendarActivity[]> {
  const map = new Map<string, CalendarActivity[]>();
  for (const iso of dayIsos) map.set(iso, []);
  for (const a of activities) {
    const startKey = zonedYmd(a.dueAt, zone);
    const endKey = lastDayOf(a, zone);
    for (const iso of dayIsos) {
      if (iso >= startKey && iso <= endKey) map.get(iso)?.push(a);
    }
  }
  return map;
}
