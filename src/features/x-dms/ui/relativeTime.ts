import { formatRelativeAge } from "@/lib/relativeAge";

export function formatXRelativeTime(iso: string, now: Date = new Date()): string {
  return formatRelativeAge(new Date(iso), now);
}
