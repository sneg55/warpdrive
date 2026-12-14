import { SHORT_MONTH_DATE_FORMAT } from "@/constants/dateFormats";
import { formatDateTime } from "@/lib/formatDateTime";

export function fmtDate(d: Date | string | null, zone: string): string {
  if (d === null) return "";
  return formatDateTime(d, zone, SHORT_MONTH_DATE_FORMAT);
}

export function fmtDateOnly(d: string | null | undefined): string {
  if (d === null || d === undefined || d === "") return "";
  const parts = d.split("-");
  if (parts.length !== 3) return "";
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const day = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(day)) return "";
  return formatDateTime(new Date(Date.UTC(y, m - 1, day)), "UTC", SHORT_MONTH_DATE_FORMAT);
}
