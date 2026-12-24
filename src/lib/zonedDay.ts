import { formatDateTime } from "./formatDateTime";
import { zonedInstantAtOrAfter } from "./zonedInstant";

const MS_PER_DAY = 86_400_000;
const MS_PER_MINUTE = 60_000;

const WALL_CLOCK_FIELDS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hourCycle: "h23",
};

export function wallClockMs(instant: Date, zone: string): number {
  const [month = 1, day = 1, year = 1970, hour = 0, minute = 0, second = 0] = formatDateTime(
    instant,
    zone,
    WALL_CLOCK_FIELDS,
  )
    .split(/\D+/)
    .map(Number);
  return Date.UTC(year, month - 1, day, hour, minute, second);
}

function wallClockToInstant(wallMs: number, zone: string): Date {
  const wall = new Date(wallMs);
  const minuteOfDay = wall.getUTCHours() * 60 + wall.getUTCMinutes();
  return zonedInstantAtOrAfter(wall.toISOString().slice(0, 10), minuteOfDay, zone) ?? wall;
}

export function instantFromParts(ymd: string, time: string, zone: string): Date | null {
  const wallMs = Date.parse(`${ymd}T${time}Z`);
  if (Number.isNaN(wallMs) || !new Date(wallMs).toISOString().startsWith(ymd)) return null;
  return wallClockToInstant(wallMs, zone);
}

export function zonedDayStart(ymd: string, daysLater: number, zone: string): Date {
  return wallClockToInstant(Date.parse(`${ymd}T00:00Z`) + daysLater * MS_PER_DAY, zone);
}

export function shiftWallClock(instant: Date, days: number, minutes: number, zone: string): Date {
  const wallMinute = Math.floor(wallClockMs(instant, zone) / MS_PER_MINUTE) * MS_PER_MINUTE;
  return wallClockToInstant(wallMinute + days * MS_PER_DAY + minutes * MS_PER_MINUTE, zone);
}

export function zonedYmd(instant: Date, zone: string): string {
  return new Date(wallClockMs(instant, zone)).toISOString().slice(0, 10);
}

export function zonedTime(instant: Date, zone: string): string {
  return new Date(wallClockMs(instant, zone)).toISOString().slice(11, 16);
}

export function zonedMinuteOfDay(instant: Date, zone: string): number {
  const wall = new Date(wallClockMs(instant, zone));
  return wall.getUTCHours() * 60 + wall.getUTCMinutes();
}

export function zonedYear(value: Date, zone: string): number {
  return Number(formatDateTime(value, zone, { year: "numeric" }));
}

export function zonedDayNumber(value: Date, zone: string): number {
  return Math.floor(wallClockMs(value, zone) / MS_PER_DAY);
}

export function zonedCalendarDay(instant: Date, zone: string): Date {
  const wall = new Date(wallClockMs(instant, zone));
  return new Date(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
}
