import { formatDateTime } from "@/lib/formatDateTime";
import { formatRelativeAge } from "@/lib/relativeAge";
import { zonedDayNumber, zonedYear } from "@/lib/zonedDay";

function parse(iso: string | null): Date | null {
  if (iso === null || iso === "") return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatInboxListDate(
  iso: string | null,
  zone: string,
  now: Date = new Date(),
  currentYear: number = zonedYear(now, zone),
): string {
  const d = parse(iso);
  if (d === null) return "";
  const sameYear = zonedYear(d, zone) === currentYear;
  return formatDateTime(d, zone, {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function formatReaderDate(iso: string | null, zone: string, now: Date = new Date()): string {
  const d = parse(iso);
  if (d === null) return "";
  const sameYear = zonedYear(d, zone) === zonedYear(now, zone);
  const datePart = formatDateTime(d, zone, {
    month: "long",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
  const diffDays = zonedDayNumber(now, zone) - zonedDayNumber(d, zone);
  const rel = diffDays <= 0 ? "today" : diffDays === 1 ? "yesterday" : `${diffDays} days ago`;
  return `${datePart} (${rel})`;
}

export function formatTimelineEmailDate(
  iso: string | null,
  zone: string,
  now: Date = new Date(),
): string {
  const d = parse(iso);
  if (d === null) return "";
  const time = formatDateTime(d, zone, { hour: "numeric", minute: "2-digit" });
  return `${time} (${formatRelativeAge(d, now)})`;
}
