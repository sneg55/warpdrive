import type { GoalInterval } from "@/constants/goals";

export interface GoalPeriod {
  start: string;
  end: string;
}

const MS_PER_DAY = 86_400_000;

function parse(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function format(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * MS_PER_DAY);
}

function monthsPerPeriod(interval: Exclude<GoalInterval, "weekly">): number {
  switch (interval) {
    case "monthly":
      return 1;
    case "quarterly":
      return 3;
    case "yearly":
      return 12;
  }
}

function weeklyWindow(start: Date, on: Date): { from: Date; to: Date } {
  const index = Math.floor((on.getTime() - start.getTime()) / (7 * MS_PER_DAY));
  const from = addDays(start, index * 7);
  return { from, to: addDays(from, 6) };
}

function calendarWindow(
  interval: Exclude<GoalInterval, "weekly">,
  on: Date,
): { from: Date; to: Date } {
  const months = monthsPerPeriod(interval);
  const year = on.getUTCFullYear();
  const firstMonth = on.getUTCMonth() - (on.getUTCMonth() % months);
  return {
    from: new Date(Date.UTC(year, firstMonth, 1)),
    to: new Date(Date.UTC(year, firstMonth + months, 0)),
  };
}

export function currentPeriod(
  interval: GoalInterval,
  startsOn: string,
  endsOn: string | null,
  on: string,
): GoalPeriod | null {
  const start = parse(startsOn);
  const day = parse(on);
  if (day.getTime() < start.getTime()) return null;

  const end = endsOn === null ? null : parse(endsOn);
  if (end !== null && day.getTime() > end.getTime()) return null;

  const window = interval === "weekly" ? weeklyWindow(start, day) : calendarWindow(interval, day);
  const to = end !== null && window.to.getTime() > end.getTime() ? end : window.to;

  return { start: format(window.from), end: format(to) };
}

export function elapsedFraction(period: GoalPeriod, on: string): number {
  const start = parse(period.start).getTime();
  const end = parse(period.end).getTime();
  const day = parse(on).getTime();
  if (day < start) return 0;
  const totalDays = (end - start) / MS_PER_DAY + 1;
  const doneDays = (day - start) / MS_PER_DAY + 1;
  return Math.min(1, doneDays / totalDays);
}

export function periodDays(period: GoalPeriod): string[] {
  const end = parse(period.end).getTime();
  const days: string[] = [];
  for (let d = parse(period.start); d.getTime() <= end; d = addDays(d, 1)) days.push(format(d));
  return days;
}
