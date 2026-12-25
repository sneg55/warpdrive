import type { IsoWeekday, WeeklyHours } from "@/constants/scheduling";
import type { SchedulingLink } from "@/db/schema/scheduling";

export interface LinkListItem {
  id: string;
  kind: SchedulingLink["kind"];
  meetingName: string;
  durationMinutes: number;
  videoMode: SchedulingLink["videoMode"];
  hoursSummary: string | null;
  timeZone: string | null;
  offeredCount: number | null;
  openCount: number | null;
  bookedFor: string | null;
  url: string;
}

export interface SavedLink {
  id: string;
  name: string;
  url: string;
}

const DAYS: [IsoWeekday, string][] = [
  ["1", "Mon"],
  ["2", "Tue"],
  ["3", "Wed"],
  ["4", "Thu"],
  ["5", "Fri"],
  ["6", "Sat"],
  ["7", "Sun"],
];
const MIN_RANGE_DAYS = 3;
const MINUTES_PER_HOUR = 60;

export function clock(minute: number): string {
  const hour = Math.floor(minute / MINUTES_PER_HOUR);
  return [hour, minute % MINUTES_PER_HOUR].map((n) => String(n).padStart(2, "0")).join(":");
}

function dayNames(indexes: number[]): string {
  const runs: number[][] = [];
  for (const index of indexes) {
    const run = runs.at(-1);
    if (run !== undefined && run.at(-1) === index - 1) run.push(index);
    else runs.push([index]);
  }
  const name = (index: number | undefined) => DAYS[index ?? 0]?.[1] ?? "";
  return runs
    .map((run) =>
      run.length >= MIN_RANGE_DAYS
        ? `${name(run[0])} to ${name(run.at(-1))}`
        : run.map(name).join(", "),
    )
    .join(", ");
}

export function weeklyHoursSummary(hours: WeeklyHours): string {
  const groups = new Map<string, number[]>();
  DAYS.forEach(([day], index) => {
    const windows = hours[day]
      .map((w) => `${clock(w.startMinute)}-${clock(w.endMinute)}`)
      .join(", ");
    if (windows === "") return;
    groups.set(windows, [...(groups.get(windows) ?? []), index]);
  });
  return [...groups].map(([windows, days]) => `${dayNames(days)} ${windows}`).join("; ");
}
