const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;

export interface RelativeAge {
  unit: "now" | "minute" | "hour" | "day";
  count: number;
}

export function relativeAge(at: Date, now: Date): RelativeAge {
  const minutes = Math.floor((now.getTime() - at.getTime()) / MS_PER_MINUTE);
  if (minutes < 1) return { unit: "now", count: 0 };
  if (minutes < MINUTES_PER_HOUR) return { unit: "minute", count: minutes };
  const hours = Math.floor(minutes / MINUTES_PER_HOUR);
  if (hours < HOURS_PER_DAY) return { unit: "hour", count: hours };
  return { unit: "day", count: Math.floor(hours / HOURS_PER_DAY) };
}

export function formatRelativeAge(at: Date, now: Date): string {
  if (Number.isNaN(at.getTime())) return "";
  const { unit, count } = relativeAge(at, now);
  if (unit === "now") return "just now";
  if (unit === "minute" && count === 1) return "a minute ago";
  return `${count} ${unit}${count === 1 ? "" : "s"} ago`;
}
