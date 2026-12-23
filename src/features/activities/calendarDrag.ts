import type { CalendarActivity } from "./calendar";
import { anchorDate } from "./calendarView";
import type { ActivityUpdateInput } from "./schemas";
import { HOUR_HEIGHT_PX, HOURS, localDayIso, placeBlock } from "./weekAgenda";

const MINUTES_PER_HOUR = 60;
const MS_PER_DAY = 86_400_000;
const DAY_MINUTES = HOURS.length * MINUTES_PER_HOUR;
const SLOT_MINUTES = MINUTES_PER_HOUR;

export interface CalendarChipActivity extends CalendarActivity {
  saving?: boolean;
}

export interface DragStep {
  fromIso: string;
  toIso: string;
  deltaPx: number;
}

function pxToMinutes(px: number): number {
  return (px / HOUR_HEIGHT_PX) * MINUTES_PER_HOUR;
}

function minuteOfDay(d: Date): number {
  return d.getHours() * MINUTES_PER_HOUR + d.getMinutes();
}

function shiftWallClock(d: Date, days: number, minutes: number): Date {
  return new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() + days,
    d.getHours(),
    d.getMinutes() + minutes,
  );
}

function notBefore(end: Date, start: Date): Date {
  return end < start ? start : end;
}

function lastEndMinute(a: CalendarActivity): number {
  return a.endAt == null ? DAY_MINUTES : DAY_MINUTES - 1;
}

function snapStart(a: CalendarActivity, deltaMinutes: number): number {
  const start = minuteOfDay(a.dueAt);
  if (Math.abs(deltaMinutes) < SLOT_MINUTES / 2) return start;
  const snapped = Math.round((start + deltaMinutes) / SLOT_MINUTES) * SLOT_MINUTES;
  const lastFit =
    Math.floor((lastEndMinute(a) - (a.durationMinutes ?? 0)) / SLOT_MINUTES) * SLOT_MINUTES;
  const latest = Math.max(start, Math.min(lastFit, DAY_MINUTES - SLOT_MINUTES));
  return Math.max(0, Math.min(snapped, latest));
}

export function moveActivity(a: CalendarActivity, step: DragStep): CalendarActivity | null {
  const days = (anchorDate(step.toIso).getTime() - anchorDate(step.fromIso).getTime()) / MS_PER_DAY;
  const minutes = a.allDay ? 0 : snapStart(a, pxToMinutes(step.deltaPx)) - minuteOfDay(a.dueAt);
  if (days === 0 && minutes === 0) return null;
  const dueAt = shiftWallClock(a.dueAt, days, minutes);
  const endAt =
    a.endAt == null ? a.endAt : notBefore(shiftWallClock(a.endAt, days, minutes), dueAt);
  return { ...a, dueAt, endAt };
}

export function reschedulePatch(
  before: CalendarActivity,
  after: CalendarActivity,
): ActivityUpdateInput {
  const patch: ActivityUpdateInput = { id: before.id };
  if (after.dueAt !== before.dueAt) {
    patch.dueAt = after.dueAt.toISOString();
    patch.allDay = after.allDay;
  }
  if (after.endAt !== before.endAt) patch.endAt = after.endAt?.toISOString() ?? null;
  if (after.durationMinutes !== before.durationMinutes) {
    patch.durationMinutes = after.durationMinutes;
  }
  return patch;
}

export function canResize(a: CalendarActivity): boolean {
  if (a.allDay) return false;
  if (a.endAt == null || localDayIso(a.endAt) === localDayIso(a.dueAt)) return true;
  return minuteOfDay(a.endAt) === minuteOfDay(a.dueAt) + (a.durationMinutes ?? 0);
}

export function resizeActivity(a: CalendarActivity, deltaPx: number): CalendarActivity | null {
  const start = minuteOfDay(a.dueAt);
  const lastEnd = lastEndMinute(a);
  const { heightPx } = placeBlock(a.dueAt, a.durationMinutes);
  const drawnEnd = Math.min(start + pxToMinutes(heightPx), lastEnd);
  const snapped = Math.round((drawnEnd + pxToMinutes(deltaPx)) / SLOT_MINUTES) * SLOT_MINUTES;
  const firstEnd = (Math.floor(start / SLOT_MINUTES) + 1) * SLOT_MINUTES;
  const end = Math.min(lastEnd, Math.max(firstEnd, snapped));
  if (end === drawnEnd || Math.sign(end - drawnEnd) !== Math.sign(deltaPx)) return null;
  const endAt =
    a.endAt == null
      ? a.endAt
      : notBefore(shiftWallClock(a.endAt, 0, end - minuteOfDay(a.endAt)), a.dueAt);
  return { ...a, durationMinutes: end - start, endAt };
}
