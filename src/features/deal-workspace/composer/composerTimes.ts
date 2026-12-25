import { composeDueAtIso, isoToZonedParts } from "@/features/activities/activityTime";
import type { EditableActivity } from "@/features/activities/getForEdit";

const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const MINUTES_PER_DAY = 1440;

export interface ShownTimes {
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
}

export interface ComposerTimes extends ShownTimes {
  hiddenLength: number | null;
}

function plusMinutes(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) + minutes * MS_PER_MINUTE).toISOString();
}

function plusDays(ymd: string, days: number): string {
  return new Date(Date.parse(ymd) + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function shownLength(t: ShownTimes, zone: string): number | null {
  if (t.startTime === "" || t.endTime === "") return null;
  const endDay = t.endDate === "" ? t.startDate : t.endDate;
  const start = composeDueAtIso(t.startDate, t.startTime, zone);
  const end = composeDueAtIso(endDay, t.endTime, zone);
  if (start === null || end === null) return null;
  return Math.round((Date.parse(end) - Date.parse(start)) / MS_PER_MINUTE);
}

export function storableLength(t: ShownTimes, zone: string): number | null {
  const length = shownLength(t, zone);
  return length !== null && length > 0 && length < MINUTES_PER_DAY ? length : null;
}

export function shownTimesOf(stored: EditableActivity, zone: string): ShownTimes {
  const { dueAt, allDay, endAt, durationMinutes } = stored;
  const start = isoToZonedParts(dueAt, allDay, zone);
  const shown = { startDate: start.date, startTime: start.time };
  if (endAt !== null || dueAt === null || allDay || durationMinutes === null) {
    const end = isoToZonedParts(endAt, allDay, zone);
    return { ...shown, endDate: end.date, endTime: end.time };
  }
  const end = isoToZonedParts(plusMinutes(dueAt, durationMinutes), false, zone);
  return { ...shown, endDate: end.date === start.date ? "" : end.date, endTime: end.time };
}

export function endsBeforeStart(t: ShownTimes, zone: string): boolean {
  if (t.endDate === "") {
    const length = shownLength(t, zone);
    return length !== null && length <= 0;
  }
  const start = composeDueAtIso(t.startDate, t.startTime, zone);
  const end = composeDueAtIso(t.endDate, t.endTime, zone);
  return start !== null && end !== null && Date.parse(end) < Date.parse(start);
}

function lengthToKeep(t: ComposerTimes, zone: string): number | null {
  if (t.endTime === "") return t.hiddenLength;
  const length = shownLength(t, zone);
  if (length === null || length < 0) return null;
  return length === 0 && t.endDate === "" ? null : length;
}

function withEndDateMoved(t: ComposerTimes, startDate: string): ComposerTimes {
  if (t.endDate === "" || t.startDate === "" || startDate === "") return { ...t, startDate };
  const days = (Date.parse(startDate) - Date.parse(t.startDate)) / MS_PER_DAY;
  return { ...t, startDate, endDate: plusDays(t.endDate, days) };
}

export function withStart(
  t: ComposerTimes,
  change: Partial<Pick<ShownTimes, "startDate" | "startTime">>,
  zone: string,
): ComposerTimes {
  const moved = { ...t, ...change };
  const length = lengthToKeep(t, zone);
  if (length === null) {
    const movesByDays = t.startTime === "" || t.endTime === "";
    return movesByDays
      ? { ...withEndDateMoved(t, moved.startDate), startTime: moved.startTime }
      : moved;
  }
  const start = composeDueAtIso(moved.startDate, moved.startTime, zone);
  if (start === null || moved.startTime === "") {
    const byDays = withEndDateMoved(t, moved.startDate);
    const endDate = length < MINUTES_PER_DAY ? "" : byDays.endDate;
    return { ...moved, endDate, endTime: "", hiddenLength: length };
  }
  const end = isoToZonedParts(plusMinutes(start, length), false, zone);
  const dateWasShown = t.endDate !== "" && t.endDate === t.startDate;
  const needsDate = dateWasShown || end.date !== moved.startDate;
  return { ...moved, endDate: needsDate ? end.date : "", endTime: end.time };
}
