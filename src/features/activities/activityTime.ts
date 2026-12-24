import { instantFromParts, zonedTime, zonedYmd } from "@/lib/zonedDay";

function toMinutes(time: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(time);
  if (m === null) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

export interface ComposedDueAt {
  iso: string | null;
  allDay: boolean;
}

export function composeDueAt(startDate: string, startTime: string, zone: string): ComposedDueAt {
  const iso = composeDueAtIso(startDate, startTime, zone);
  return { iso, allDay: iso !== null && startTime === "" };
}

export function composeDueAtIso(startDate: string, startTime: string, zone: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null;
  const time = startTime === "" ? "00:00" : startTime;
  return instantFromParts(startDate, time, zone)?.toISOString() ?? null;
}

export function isoToZonedParts(
  iso: string | null,
  allDay: boolean,
  zone: string,
): { date: string; time: string } {
  if (iso === null) return { date: "", time: "" };
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return { date: "", time: "" };
  return { date: zonedYmd(instant, zone), time: allDay ? "" : zonedTime(instant, zone) };
}

export function deriveDurationMinutes(startTime: string, endTime: string): number | null {
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  if (start === null || end === null) return null;
  return end > start ? end - start : null;
}
