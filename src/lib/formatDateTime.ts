export const APP_LOCALE = "en-US";

const FIELD_KEYS = [
  "weekday",
  "year",
  "month",
  "day",
  "dayPeriod",
  "hour",
  "minute",
  "second",
  "fractionalSecondDigits",
  "dateStyle",
  "timeStyle",
] as const;

const DEFAULT_FIELDS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function withDefaultFields(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormatOptions {
  const named = FIELD_KEYS.some((key) => options[key] !== undefined);
  return named ? options : { ...DEFAULT_FIELDS, ...options };
}

function formatterFor(timeZone: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const sorted = Object.entries(options).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const key = `${timeZone}|${JSON.stringify(sorted)}`;
  const cached = formatters.get(key);
  if (cached !== undefined) return cached;
  const created = new Intl.DateTimeFormat(APP_LOCALE, { ...withDefaultFields(options), timeZone });
  formatters.set(key, created);
  return created;
}

export function formatDateTime(
  value: string | Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "Invalid Date";
  return formatterFor(timeZone, options).format(date);
}
