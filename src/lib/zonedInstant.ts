import { APP_LOCALE } from "./formatDateTime";

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 1440;
const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE;
const DAYS_REACHED = 3;
const ISO_DATE_LENGTH = 10;

const WALL_FIELDS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
};

const wallClocks = new Map<string, Intl.DateTimeFormat>();

function wallClockOf(timeZone: string): Intl.DateTimeFormat {
  const known = wallClocks.get(timeZone);
  if (known !== undefined) return known;
  const created = new Intl.DateTimeFormat(APP_LOCALE, { ...WALL_FIELDS, timeZone });
  wallClocks.set(timeZone, created);
  return created;
}

function wallTimeAsUtcMs(instant: number, zone: string): number {
  if (Number.isNaN(instant)) return Number.NaN;
  const [month = 1, day = 1, year = 1970, hour = 0, minute = 0] = wallClockOf(zone)
    .format(instant)
    .split(/\D+/)
    .map(Number);
  return Date.UTC(year, month - 1, day, hour, minute);
}

function offsetAt(instant: number, zone: string): number {
  return wallTimeAsUtcMs(instant, zone) - instant;
}

interface Offsets {
  before: number;
  after: number;
  changesAt: number;
}

function offsetsBetween(from: number, to: number, zone: string): Offsets {
  const before = offsetAt(from, zone);
  const after = offsetAt(to, zone);
  if (before === after) return { before, after, changesAt: to };
  let last = from / MS_PER_MINUTE;
  let first = to / MS_PER_MINUTE;
  while (first - last > 1) {
    const middle = Math.floor((last + first) / 2);
    if (offsetAt(middle * MS_PER_MINUTE, zone) === before) last = middle;
    else first = middle;
  }
  return { before, after, changesAt: first * MS_PER_MINUTE };
}

export class ZonedDay {
  private readonly midnight: number;
  private readonly offsets: Offsets;

  constructor(dateIso: string, zone: string) {
    this.midnight = Date.parse(`${dateIso}T00:00:00Z`);
    const to = this.midnight + DAYS_REACHED * MS_PER_DAY;
    this.offsets = offsetsBetween(this.midnight - MS_PER_DAY, to, zone);
  }

  instantsShowing(minuteOfDay: number): number[] {
    const wall = this.midnight + minuteOfDay * MS_PER_MINUTE;
    const { before, after, changesAt } = this.offsets;
    if (before === after) return [wall - before];
    return [wall - before, wall - after].filter((instant, index) =>
      index === 0 ? instant < changesAt : instant >= changesAt,
    );
  }

  at(minuteOfDay: number): Date | null {
    const instants = this.instantsShowing(minuteOfDay);
    return instants.length === 0 ? null : new Date(Math.min(...instants));
  }

  atOrAfter(minuteOfDay: number): Date | null {
    for (let probe = minuteOfDay; probe <= minuteOfDay + MINUTES_PER_DAY; probe += 1) {
      const instant = this.at(probe);
      if (instant !== null) return instant;
    }
    return null;
  }
}

export function zonedInstant(dateIso: string, minuteOfDay: number, zone: string): Date | null {
  return new ZonedDay(dateIso, zone).at(minuteOfDay);
}

export function isRepeatedWallTime(instant: Date, zone: string): boolean {
  const wall = new Date(wallTimeAsUtcMs(instant.getTime(), zone));
  const minuteOfDay = wall.getUTCHours() * MINUTES_PER_HOUR + wall.getUTCMinutes();
  const day = new ZonedDay(wall.toISOString().slice(0, ISO_DATE_LENGTH), zone);
  return day.instantsShowing(minuteOfDay).length > 1;
}

export function zonedInstantAtOrAfter(
  dateIso: string,
  minuteOfDay: number,
  zone: string,
): Date | null {
  return new ZonedDay(dateIso, zone).atOrAfter(minuteOfDay);
}
