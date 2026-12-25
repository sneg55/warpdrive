import { addDaysUtc, addMonthsUtc, endOfDayUtc, monthGridDays, monthGridRange } from "./monthGrid";
import { weekDays } from "./weekGrid";

export type CalendarViewName = "week" | "month";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isValidIsoDate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00.000Z`);
  if (Number.isNaN(t)) return false;
  return new Date(t).toISOString().slice(0, 10) === s;
}

export function anchorDate(anchorIso: string): Date {
  return new Date(`${anchorIso}T00:00:00.000Z`);
}

export function parseCalendarParams(
  raw: { view?: string; d?: string },
  todayIso: string,
): { view: CalendarViewName; anchorIso: string } {
  const view: CalendarViewName = raw.view === "month" ? "month" : "week";
  const anchorIso = raw.d !== undefined && isValidIsoDate(raw.d) ? raw.d : todayIso;
  return { view, anchorIso };
}

function withZoneSlack(range: { from: Date; to: Date }): { from: Date; to: Date } {
  return { from: addDaysUtc(range.from, -1), to: addDaysUtc(range.to, 1) };
}

export function selectWindow(
  view: CalendarViewName,
  anchorIso: string,
): { days: Date[]; range: { from: Date; to: Date } } {
  const anchor = anchorDate(anchorIso);
  if (view === "month") {
    return { days: monthGridDays(anchor), range: withZoneSlack(monthGridRange(anchor)) };
  }
  const days = weekDays(anchor);
  const first = days[0] ?? anchor;
  return {
    days,
    range: withZoneSlack({ from: first, to: endOfDayUtc(addDaysUtc(first, 6)) }),
  };
}

export function stepAnchorIso(view: CalendarViewName, anchorIso: string, dir: 1 | -1): string {
  const anchor = anchorDate(anchorIso);
  const next = view === "month" ? addMonthsUtc(anchor, dir) : addDaysUtc(anchor, 7 * dir);
  return next.toISOString().slice(0, 10);
}

export function monthTitle(anchorIso: string): string {
  const d = anchorDate(anchorIso);
  return `${MONTH_NAMES[d.getUTCMonth()] ?? ""} ${d.getUTCFullYear()}`;
}

export function weekTitle(dayIso: string): string {
  const d = anchorDate(dayIso);
  const month = (MONTH_NAMES[d.getUTCMonth()] ?? "").slice(0, 3);
  return `${month} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

export function calendarHref(view: CalendarViewName, dayIso: string | null): string {
  const day = dayIso === null ? "" : `&d=${dayIso}`;
  return `/activities/calendar?view=${view}${day}`;
}
