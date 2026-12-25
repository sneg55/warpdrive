import type { IsoWeekday, WeeklyHours } from "@/constants/scheduling";
import { generateSlots, type Interval, type SlotRule } from "./slots";

type GeneralRule = Extract<SlotRule, { kind: "general" }>;

export const MONDAY = "2026-07-06";
export const EARLIER = new Date("2026-07-01T00:00:00Z");

export function at(time: string, date: string = MONDAY): Date {
  return new Date(`${date}T${time}:00Z`);
}

export function interval(from: string, to: string): Interval {
  return { start: at(from), end: at(to) };
}

export function hours(days: IsoWeekday[], ...windows: [number, number][]): WeeklyHours {
  const week: WeeklyHours = { "1": [], "2": [], "3": [], "4": [], "5": [], "6": [], "7": [] };
  for (const day of days) {
    week[day] = windows.map(([startMinute, endMinute]) => ({ startMinute, endMinute }));
  }
  return week;
}

export function general(overrides: Partial<GeneralRule> = {}): GeneralRule {
  return {
    kind: "general",
    timeZone: "UTC",
    weeklyHours: hours(["1"], [540, 660]),
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 0,
    minimumNoticeMinutes: 0,
    daysAhead: 60,
    openFrom: null,
    openUntil: null,
    ...overrides,
  };
}

export function slotsOf(
  rule: SlotRule,
  options: {
    duration?: number;
    busy?: Interval[];
    now?: Date;
    range?: Interval;
  } = {},
): string[] {
  return generateSlots({
    rule,
    durationMinutes: options.duration ?? 30,
    busy: options.busy ?? [],
    now: options.now ?? EARLIER,
    range: options.range ?? { start: at("00:00"), end: at("00:00", "2026-07-13") },
  }).map((start) => start.toISOString());
}

export function isos(...times: string[]): string[] {
  return times.map((time) => at(time).toISOString());
}
