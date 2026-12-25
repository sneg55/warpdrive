"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import type { CalendarViewName } from "@/features/activities/calendarView";
import { useViewerZone } from "@/lib/useViewerZone";
import { zonedYmd } from "@/lib/zonedDay";

const MONTH_CHARS = "2026-01".length;

export function BrowserTodayRedirect({
  view,
  anchorIso,
  dayIsos,
}: {
  view: CalendarViewName;
  anchorIso: string;
  dayIsos: string[];
}): null {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const zone = useViewerZone();
  const shownDays = dayIsos.join(",");
  const shownMonth = view === "month" ? anchorIso.slice(0, MONTH_CHARS) : null;

  useEffect(() => {
    if (zone === null) return;
    const today = zonedYmd(new Date(), zone);
    const isShown =
      shownMonth === null ? shownDays.split(",").includes(today) : today.startsWith(shownMonth);
    if (isShown) return;
    const params = new URLSearchParams(searchParams);
    params.set("d", today);
    router.replace(`${pathname}?${params}`, { scroll: false });
  }, [zone, shownDays, shownMonth, router, pathname, searchParams]);

  return null;
}
