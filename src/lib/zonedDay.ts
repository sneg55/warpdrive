import { formatDateTime } from "./formatDateTime";

const MS_PER_DAY = 86_400_000;

export function zonedYear(value: Date, zone: string): number {
  return Number(formatDateTime(value, zone, { year: "numeric" }));
}

export function zonedDayNumber(value: Date, zone: string): number {
  const [month = 1, day = 1, year = 1970] = formatDateTime(value, zone, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
  })
    .split("/")
    .map(Number);
  return Date.UTC(year, month - 1, day) / MS_PER_DAY;
}
