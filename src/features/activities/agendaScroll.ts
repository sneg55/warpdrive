import { zonedMinuteOfDay } from "@/lib/zonedDay";
import { splitAllDay } from "./agendaLayout";
import type { CalendarActivity } from "./calendar";

export const DEFAULT_START_HOUR = 8;

export function initialScrollHour(items: CalendarActivity[], zone: string): number {
  const { timed } = splitAllDay(items);
  let earliest = DEFAULT_START_HOUR;
  for (const a of timed) {
    earliest = Math.min(earliest, Math.floor(zonedMinuteOfDay(a.dueAt, zone) / 60));
  }
  return earliest;
}
