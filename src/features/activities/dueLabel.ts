import { formatDateTime } from "@/lib/formatDateTime";

export function fmtDue(
  due: string | Date | null,
  allDay: boolean,
  zone: string,
  { withYear = false }: { withYear?: boolean } = {},
): string {
  if (due === null) return "-";
  return formatDateTime(due, zone, {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
    ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }),
  });
}
