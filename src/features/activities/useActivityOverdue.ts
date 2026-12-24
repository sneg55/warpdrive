"use client";
import { useViewerZone } from "@/lib/useViewerZone";
import { isActivityOverdue } from "./overdue";
import { useLocalNow } from "./useLocalNow";

export function useActivityOverdue({
  dueAt,
  allDay,
  done,
}: {
  dueAt: Date | null;
  allDay: boolean;
  done: boolean;
}): boolean {
  const now = useLocalNow();
  const zone = useViewerZone();
  return now !== null && zone !== null && isActivityOverdue(dueAt, allDay, done, now, zone);
}
