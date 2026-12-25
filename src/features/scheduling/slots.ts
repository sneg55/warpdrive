import type { z } from "zod";
import { AppError, ERROR_IDS } from "@/constants/errorIds";
import { type IsoWeekday, SCHEDULING_LIMITS, type WeeklyHours } from "@/constants/scheduling";
import type { SchedulingLink } from "@/db/schema/scheduling";
import { zonedDayNumber } from "@/lib/zonedDay";
import { ZonedDay, zonedInstantAtOrAfter } from "@/lib/zonedInstant";
import { offeredStartsSchema, weeklyHoursSchema } from "./schemas";

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const ISO_DATE_LENGTH = 10;
const SUNDAY: IsoWeekday = "7";

export interface Interval {
  start: Date;
  end: Date;
}

export type SlotRule =
  | {
      kind: "general";
      timeZone: string;
      weeklyHours: WeeklyHours;
      bufferBeforeMinutes: number;
      bufferAfterMinutes: number;
      minimumNoticeMinutes: number;
      daysAhead: number;
      openFrom: string | null;
      openUntil: string | null;
    }
  | { kind: "specific"; offeredStarts: Date[] };

type GeneralRule = Extract<SlotRule, { kind: "general" }>;

interface SlotQuery {
  durationMinutes: number;
  busy: Interval[];
  now: Date;
  range: Interval;
}

export function overlaps(busy: Interval, from: number, to: number): boolean {
  const start = busy.start.getTime();
  const end = busy.end.getTime();
  if (start === end) return start >= from && start < to;
  return start < to && end > from;
}

function dateOfDay(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, ISO_DATE_LENGTH);
}

function dayOfDate(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / MS_PER_DAY;
}

function dayStart(day: number, zone: string, otherwise: number): number {
  return zonedInstantAtOrAfter(dateOfDay(day), 0, zone)?.getTime() ?? otherwise;
}

function between(start: number, end: number): Interval | null {
  return start < end ? { start: new Date(start), end: new Date(end) } : null;
}

export function intersect(a: Interval | null, b: Interval): Interval | null {
  if (a === null) return null;
  return between(
    Math.max(a.start.getTime(), b.start.getTime()),
    Math.min(a.end.getTime(), b.end.getTime()),
  );
}

function generalWindow(rule: GeneralRule, now: Date): Interval | null {
  const earliest = now.getTime() + rule.minimumNoticeMinutes * MS_PER_MINUTE;
  const pastLatest = now.getTime() + rule.daysAhead * MS_PER_DAY + 1;
  const { openFrom, openUntil, timeZone } = rule;
  const opens = openFrom === null ? earliest : dayStart(dayOfDate(openFrom), timeZone, earliest);
  const closes =
    openUntil === null ? pastLatest : dayStart(dayOfDate(openUntil) + 1, timeZone, pastLatest);
  return between(Math.max(earliest, opens), Math.min(pastLatest, closes));
}

export function bookableWindow(rule: SlotRule, now: Date): Interval | null {
  if (rule.kind === "general") return generalWindow(rule, now);
  const ahead = rule.offeredStarts
    .map((start) => start.getTime())
    .filter((at) => at > now.getTime());
  return ahead.length === 0 ? null : between(Math.min(...ahead), Math.max(...ahead) + 1);
}

function startsOnDate(rule: GeneralRule, date: string, durationMinutes: number): Date[] {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const key = weekday === 0 ? SUNDAY : (String(weekday) as IsoWeekday);
  const windows = rule.weeklyHours[key];
  if (windows.length === 0) return [];
  const day = new ZonedDay(date, rule.timeZone);
  const step = Math.max(durationMinutes, SCHEDULING_LIMITS.durationMinMinutes);
  const starts: Date[] = [];
  for (const window of windows) {
    const end = day.atOrAfter(window.endMinute);
    if (end === null) continue;
    for (let minute = window.startMinute; minute < window.endMinute; minute += step) {
      const start = day.at(minute);
      if (start === null) continue;
      if (start.getTime() + durationMinutes * MS_PER_MINUTE <= end.getTime()) starts.push(start);
    }
  }
  return starts;
}

function generalStarts(rule: GeneralRule, query: SlotQuery): Date[] {
  const { now, range, durationMinutes, busy } = query;
  const open = intersect(generalWindow(rule, now), range);
  if (open === null) return [];
  const before = rule.bufferBeforeMinutes * MS_PER_MINUTE;
  const after = (durationMinutes + rule.bufferAfterMinutes) * MS_PER_MINUTE;
  const starts: Date[] = [];
  const lastDay = zonedDayNumber(open.end, rule.timeZone) + 1;
  for (let day = zonedDayNumber(open.start, rule.timeZone) - 1; day <= lastDay; day += 1) {
    starts.push(...startsOnDate(rule, dateOfDay(day), durationMinutes));
  }
  return starts.filter((start) => {
    const at = start.getTime();
    if (start < open.start || start >= open.end) return false;
    return !busy.some((block) => overlaps(block, at - before, at + after));
  });
}

function specificStarts(offered: Date[], query: SlotQuery): Date[] {
  const length = query.durationMinutes * MS_PER_MINUTE;
  return offered.filter((start) => {
    const at = start.getTime();
    if (at <= query.now.getTime()) return false;
    return !query.busy.some((block) => overlaps(block, at, at + length));
  });
}

export function generateSlots({ rule, ...query }: SlotQuery & { rule: SlotRule }): Date[] {
  const starts =
    rule.kind === "general"
      ? generalStarts(rule, query)
      : specificStarts(rule.offeredStarts, query);
  const from = query.range.start.getTime();
  const to = query.range.end.getTime();
  const inRange = starts.map((start) => start.getTime()).filter((at) => at >= from && at < to);
  return [...new Set(inRange)].sort((a, b) => a - b).map((at) => new Date(at));
}

export function subtractInterval(busy: Interval[], own: Interval): Interval[] {
  return busy.flatMap((block) => {
    if (!overlaps(block, own.start.getTime(), own.end.getTime())) return [block];
    const pieces: Interval[] = [];
    if (block.start < own.start) pieces.push({ start: block.start, end: own.start });
    if (block.end > own.end) pieces.push({ start: own.end, end: block.end });
    return pieces;
  });
}

export function parseColumn<T>(schema: z.ZodType<T>, value: unknown, rowId: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new AppError(ERROR_IDS.SCHED_INPUT_INVALID, "Stored scheduling row is unreadable", {
      rowId,
    });
  }
  return parsed.data;
}

export function slotRuleOf(link: SchedulingLink): SlotRule {
  if (link.kind === "specific") {
    const starts = parseColumn(offeredStartsSchema, link.offeredStarts, link.id);
    return { kind: "specific", offeredStarts: starts.map((start) => new Date(start)) };
  }
  return {
    kind: "general",
    timeZone: link.timeZone,
    weeklyHours: parseColumn(weeklyHoursSchema, link.weeklyHours, link.id),
    bufferBeforeMinutes: link.bufferBeforeMinutes,
    bufferAfterMinutes: link.bufferAfterMinutes,
    minimumNoticeMinutes: link.minimumNoticeMinutes,
    daysAhead: link.daysAhead,
    openFrom: link.openFrom,
    openUntil: link.openUntil,
  };
}
