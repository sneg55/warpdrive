import { zonedMinuteOfDay, zonedYmd } from "@/lib/zonedDay";
import type { CalendarActivity } from "./calendar";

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

export function placeBlock(
  dueAt: Date,
  durationMinutes: number | null,
  zone: string,
): { topPx: number; heightPx: number } {
  const topPx = (zonedMinuteOfDay(dueAt, zone) / 60) * HOUR_HEIGHT_PX;
  const heightPx =
    durationMinutes !== null
      ? Math.max((durationMinutes / 60) * HOUR_HEIGHT_PX, MIN_HEIGHT_PX)
      : MIN_HEIGHT_PX;
  return { topPx, heightPx };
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
    const endKey = a.endAt != null ? zonedYmd(a.endAt, zone) : startKey;
    for (const iso of dayIsos) {
      if (iso >= startKey && iso <= endKey) map.get(iso)?.push(a);
    }
  }
  return map;
}
