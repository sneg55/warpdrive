import { formatDateTime } from "@/lib/formatDateTime";
import { zonedDayNumber } from "@/lib/zonedDay";
import { isRepeatedWallTime, zonedInstantAtOrAfter } from "@/lib/zonedInstant";
import { PUBLIC_STRINGS as T } from "./strings";

const MS_PER_DAY = 86_400_000;
const ISO_DATE_LENGTH = 10;
const ISO_MONTH_LENGTH = 7;
const UTC = "UTC";
const NO_OFFSET = "+0";
const NO_BREAK_SPACE = "\u00a0";
const GMT_OFFSET = /GMT(\S*)$/;

export interface VisitorClock {
  zone: string;
  hour12: boolean;
}

export function usesTwelveHours(locale: string): boolean {
  return new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions().hour12 === true;
}

export function dayOf(instant: string, zone: string): string {
  const day = zonedDayNumber(new Date(instant), zone);
  return new Date(day * MS_PER_DAY).toISOString().slice(0, ISO_DATE_LENGTH);
}

export function monthOf(instant: string, zone: string): string {
  return dayOf(instant, zone).slice(0, ISO_MONTH_LENGTH);
}

export function groupByDay(starts: string[], zone: string): Map<string, string[]> {
  const days = new Map<string, string[]>();
  for (const start of starts) {
    const day = dayOf(start, zone);
    days.set(day, [...(days.get(day) ?? []), start]);
  }
  return days;
}

function firstInstantOf(month: string, zone: string): string {
  const day = `${month}-01`;
  return (zonedInstantAtOrAfter(day, 0, zone) ?? new Date(`${day}T00:00:00Z`)).toISOString();
}

export function monthBeside(month: string, direction: 1 | -1): string {
  const first = new Date(`${month}-01T00:00:00Z`);
  first.setUTCMonth(first.getUTCMonth() + direction);
  return first.toISOString().slice(0, ISO_MONTH_LENGTH);
}

export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / MS_PER_DAY;
}

export function monthRange(month: string, zone: string): { from: string; to: string } {
  return { from: firstInstantOf(month, zone), to: firstInstantOf(monthBeside(month, 1), zone) };
}

export function dayLabel(day: string): string {
  const part = (options: Intl.DateTimeFormatOptions) => formatDateTime(day, UTC, options);
  return `${part({ weekday: "short" })} ${part({ day: "numeric" })} ${part({ month: "long" })}`;
}

export function timeLabel(instant: string, { zone, hour12 }: VisitorClock): string {
  const style: Intl.DateTimeFormatOptions = hour12
    ? { hour: "numeric", minute: "2-digit", hour12: true }
    : { hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  const time = formatDateTime(instant, zone, style);
  if (!isRepeatedWallTime(new Date(instant), zone)) return time;
  return T.withOffset(time, offsetLabel(instant, zone));
}

export function slotLabel(start: string, clock: VisitorClock): string {
  return `${dayLabel(dayOf(start, clock.zone))}, ${timeLabel(start, clock)}`;
}

export function rangeLabel(a: { startsAt: string; endsAt: string }, clock: VisitorClock): string {
  const day = dayOf(a.startsAt, clock.zone);
  const year = formatDateTime(day, UTC, { year: "numeric" });
  const times = T.timeRange(timeLabel(a.startsAt, clock), timeLabel(a.endsAt, clock));
  return `${dayLabel(day)} ${year}, ${times.replaceAll(" ", NO_BREAK_SPACE)}`;
}

export function offsetLabel(instant: string, zone: string): string {
  const formatted = formatDateTime(instant, zone, { hour: "numeric", timeZoneName: "shortOffset" });
  const offset = GMT_OFFSET.exec(formatted)?.[1] ?? "";
  return `${UTC}${offset === "" ? NO_OFFSET : offset}`;
}

export function zoneLabel(zone: string): string {
  return zone.replaceAll("_", " ");
}

export function zoneWithOffset(instant: string, zone: string): string {
  return T.withOffset(zoneLabel(zone), offsetLabel(instant, zone));
}
