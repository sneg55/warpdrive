"use client";
import Link from "next/link";
import type React from "react";
import { SCHEDULING_PAGE_PATH } from "@/constants/scheduling";
import { useSchedulerOn } from "@/features/scheduling/ui/SchedulerOnProvider";
import { cn } from "@/lib/utils";

const SEGMENTS = [
  { key: "list", href: "/activities/list", label: "List" },
  { key: "calendar", href: "/activities/calendar", label: "Calendar" },
  { key: "scheduler", href: SCHEDULING_PAGE_PATH, label: "Meeting scheduler" },
] as const;

export function ActivitiesToggle({
  active,
  className,
}: {
  active: (typeof SEGMENTS)[number]["key"];
  className?: string;
}): React.ReactNode {
  const schedulerOn = useSchedulerOn();
  const shown = SEGMENTS.filter(({ key }) => key !== "scheduler" || schedulerOn);
  const segment = "rounded-sm px-2.5 py-1 text-sm transition-colors";
  return (
    <div className={cn("mb-3 inline-flex rounded-md border bg-card p-0.5", className)}>
      {shown.map(({ key, href, label }) =>
        key === active ? (
          <span
            key={key}
            aria-current="page"
            className={cn(segment, "bg-accent font-medium text-accent-foreground")}
          >
            {label}
          </span>
        ) : (
          <Link
            key={key}
            href={href}
            className={cn(segment, "text-muted-foreground hover:text-foreground")}
          >
            {label}
          </Link>
        ),
      )}
    </div>
  );
}
