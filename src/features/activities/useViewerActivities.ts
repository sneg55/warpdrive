"use client";
import { useMemo } from "react";
import { useIsClient } from "@/lib/useIsClient";
import type { CalendarActivity } from "./calendar";
import { isActivityOverdue } from "./overdue";
import { useLocalNow } from "./useLocalNow";

export function useViewerActivities(activities: CalendarActivity[]): CalendarActivity[] | null {
  const inBrowser = useIsClient();
  const nowMs = useLocalNow()?.getTime() ?? null;
  return useMemo(() => {
    if (!inBrowser) return null;
    if (nowMs === null) return activities;
    return activities.map((a) => {
      const overdue = isActivityOverdue(a.dueAt, a.allDay, a.done, nowMs);
      return overdue === a.overdue ? a : { ...a, overdue };
    });
  }, [activities, inBrowser, nowMs]);
}
