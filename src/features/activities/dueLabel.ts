import { formatDateTime } from "@/lib/formatDateTime";

export function fmtDue(iso: string | null, allDay: boolean, zone: string): string {
  if (iso === null) return "-";
  return formatDateTime(iso, zone, {
    month: "short",
    day: "numeric",
    ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }),
  });
}
