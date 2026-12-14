export const APP_LOCALE = "en-US";

export function formatDateTime(
  value: string | Date,
  timeZone: string,
  options: Intl.DateTimeFormatOptions,
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toLocaleString(APP_LOCALE, { ...options, timeZone });
}
