import { anchorDate } from "@/features/activities/calendarView";
import { HOUR_HEIGHT_PX, HOURS } from "@/features/activities/weekAgenda";
import { weekDays } from "@/features/activities/weekGrid";
import { formatDateTime } from "@/lib/formatDateTime";
import { zonedInstant, zonedInstantAtOrAfter } from "@/lib/zonedInstant";
import { type Interval, overlaps } from "../slots";

const MINUTES_PER_HOUR = 60;
const MS_PER_MINUTE = 60_000;
const ISO_DATE_LENGTH = 10;
export const CELL_MINUTES = 30;
const DAY_MINUTES = HOURS.length * MINUTES_PER_HOUR;
export const CELLS_PER_DAY = DAY_MINUTES / CELL_MINUTES;
export const DAY_HEIGHT_PX = HOURS.length * HOUR_HEIGHT_PX;

export type CellState = "free" | "busy" | "past" | "missing";

export interface GridCell {
  minute: number;
  start: string | null;
  state: CellState;
}

export interface GridBlock {
  topPx: number;
  endPx: number;
}

const isoOf = (date: Date) => date.toISOString().slice(0, ISO_DATE_LENGTH);
const toPx = (minute: number) => (minute / MINUTES_PER_HOUR) * HOUR_HEIGHT_PX;

export function weekOf(day: string): string[] {
  return weekDays(anchorDate(day)).map(isoOf);
}

export function dayAfter(day: string): string {
  const next = anchorDate(day);
  next.setUTCDate(next.getUTCDate() + 1);
  return isoOf(next);
}

function midnight(day: string, zone: string): Date {
  return zonedInstantAtOrAfter(day, 0, zone) ?? anchorDate(day);
}

export function weekRange(days: string[], zone: string): { from: string; to: string } {
  const [first = "", last = first] = [days[0], days.at(-1)];
  return {
    from: midnight(first, zone).toISOString(),
    to: midnight(dayAfter(last), zone).toISOString(),
  };
}

function cellState(start: Date | null, now: Date, busy: Interval[]): CellState {
  if (start === null) return "missing";
  const from = start.getTime();
  if (from <= now.getTime()) return "past";
  const to = from + CELL_MINUTES * MS_PER_MINUTE;
  return busy.some((block) => overlaps(block, from, to)) ? "busy" : "free";
}

export function dayCells(
  day: string,
  { zone, now, busy }: { zone: string; now: Date; busy: Interval[] },
): GridCell[] {
  return Array.from({ length: CELLS_PER_DAY }, (_, index) => {
    const minute = index * CELL_MINUTES;
    const start = zonedInstant(day, minute, zone);
    return { minute, start: start?.toISOString() ?? null, state: cellState(start, now, busy) };
  });
}

function wallMinute(instant: Date, zone: string): number {
  const time = formatDateTime(instant, zone, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return hour * MINUTES_PER_HOUR + minute;
}

interface Piece {
  top: number;
  wallEnd: number;
  realEnd: number;
}

function pieceOn(day: string, zone: string, { start, end }: Interval): Piece | null {
  const opens = midnight(day, zone);
  const closes = midnight(dayAfter(day), zone);
  if (start >= closes || end < opens || (end <= opens && start < end)) return null;
  const from = start <= opens ? opens : start;
  const to = end >= closes ? closes : end;
  const top = start <= opens ? 0 : wallMinute(start, zone);
  const minutes = (to.getTime() - from.getTime()) / MS_PER_MINUTE;
  return {
    top,
    wallEnd: end >= closes ? DAY_MINUTES : wallMinute(end, zone),
    realEnd: Math.min(DAY_MINUTES, top + minutes),
  };
}

export function blockOn(day: string, zone: string, block: Interval): GridBlock | null {
  const piece = pieceOn(day, zone, block);
  if (piece === null) return null;
  const { top, wallEnd, realEnd } = piece;
  return { topPx: toPx(top), endPx: toPx(wallEnd > top ? wallEnd : realEnd) };
}

export function meetingBlockOn(
  day: string,
  zone: string,
  start: string,
  durationMinutes: number,
): GridBlock | null {
  const piece = pieceOn(day, zone, meetingAt(start, durationMinutes));
  if (piece === null) return null;
  return { topPx: toPx(piece.top), endPx: toPx(Math.max(piece.wallEnd, piece.realEnd)) };
}

export function mergeBusy(busy: Interval[]): Interval[] {
  const merged: Interval[] = [];
  for (const { start, end } of [...busy].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    const last = merged.at(-1);
    const gap = last === undefined ? 1 : start.getTime() - last.end.getTime();
    if (last !== undefined && (gap < 0 || (gap === 0 && end > start))) {
      if (end > last.end) last.end = end;
    } else merged.push({ start, end });
  }
  return merged;
}

function meetingAt(start: string, durationMinutes: number): Interval {
  const from = new Date(start);
  return { start: from, end: new Date(from.getTime() + durationMinutes * MS_PER_MINUTE) };
}

export function overlappingStarts(starts: string[], durationMinutes: number): Set<string> {
  const sorted = [...starts].sort();
  const crowded = new Set<string>();
  sorted.forEach((start, i) => {
    const next = sorted[i + 1];
    if (next === undefined) return;
    if (Date.parse(next) - Date.parse(start) >= durationMinutes * MS_PER_MINUTE) return;
    crowded.add(start).add(next);
  });
  return crowded;
}

export function startsRunningInto(
  starts: string[],
  durationMinutes: number,
  busy: Interval[],
): string[] {
  return starts.filter((at) => {
    const { start, end } = meetingAt(at, durationMinutes);
    return busy.some((block) => overlaps(block, start.getTime(), end.getTime()));
  });
}
