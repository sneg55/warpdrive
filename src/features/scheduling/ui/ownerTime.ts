import { formatDateTime } from "@/lib/formatDateTime";
import { FALLBACK_ZONE } from "@/lib/localDayRange";
import { zonedYear } from "@/lib/zonedDay";
import { timeLabel, zoneLabel } from "./public/visitorTime";
import { SCHEDULER_STRINGS } from "./strings";

const MS_PER_MINUTE = 60_000;

export { zoneLabel };

export function clockIn(instant: string, zone: string): string {
  return timeLabel(instant, { zone, hour12: false });
}

export function weekLabel(days: string[]): string {
  const [first = "", last = first] = [days[0], days.at(-1)];
  const part = (day: string, options: Intl.DateTimeFormatOptions) =>
    formatDateTime(day, FALLBACK_ZONE, options);
  const shown = (day: string) =>
    `${part(day, { day: "numeric" })} ${part(day, { month: "short" })}`;
  const [from, to] = [first, last].map((day) => part(day, { year: "numeric" }));
  const start = from === to ? shown(first) : `${shown(first)} ${from}`;
  return SCHEDULER_STRINGS.grid.range(start, `${shown(last)} ${to}`);
}

export function whenIn(instant: string, zone: string, now: Date = new Date()): string {
  const part = (options: Intl.DateTimeFormatOptions) => formatDateTime(instant, zone, options);
  const day = `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "short" })}`;
  const year = zonedYear(new Date(instant), zone);
  const dated = year === zonedYear(now, zone) ? day : `${day} ${year}`;
  return `${dated}, ${clockIn(instant, zone)}`;
}

export function rangeIn(start: string, durationMinutes: number, zone: string): string {
  const end = new Date(Date.parse(start) + durationMinutes * MS_PER_MINUTE).toISOString();
  return SCHEDULER_STRINGS.grid.range(whenIn(start, zone), clockIn(end, zone));
}
