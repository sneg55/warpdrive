import { formatDateTime } from "@/lib/formatDateTime";

const SYNC_STAMP_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
};

export function formatSyncAt(iso: string, timeZone: string): string {
  return formatDateTime(iso, timeZone, SYNC_STAMP_OPTIONS);
}
