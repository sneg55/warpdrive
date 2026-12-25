"use client";
import { CalendarCheck2 } from "lucide-react";
import type React from "react";
import { PUBLIC_STRINGS } from "./strings";
import { useFocusOnMount } from "./useFocusOnMount";

export function Closed({ takesFocus }: { takesFocus: boolean }): React.ReactNode {
  const ref = useFocusOnMount<HTMLDivElement>(takesFocus);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="status"
      className="flex h-full flex-col items-center justify-center gap-3 py-10 text-center outline-none"
    >
      <CalendarCheck2 className="size-8 text-muted-foreground" aria-hidden="true" />
      <p className="text-base font-semibold text-balance">{PUBLIC_STRINGS.closed}</p>
    </div>
  );
}
