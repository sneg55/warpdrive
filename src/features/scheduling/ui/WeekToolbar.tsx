"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type React from "react";
import { Button } from "@/components/ui/Button";
import { weekLabel, zoneLabel } from "./ownerTime";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.grid;

export function WeekToolbar({
  days,
  zone,
  checking,
  atStart,
  onStep,
}: {
  days: string[];
  zone: string;
  checking: boolean;
  atStart: boolean;
  onStep: (direction: 1 | -1) => void;
}): React.ReactNode {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        aria-label={T.previousWeek}
        disabled={atStart}
        onClick={() => onStep(-1)}
        className="w-8 px-0"
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="sm"
        aria-label={T.nextWeek}
        onClick={() => onStep(1)}
        className="w-8 px-0"
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
      <h3 aria-live="polite" className="text-sm font-medium tabular-nums">
        {weekLabel(days)}
      </h3>
      {checking && <p className="text-sm text-muted-foreground">{T.checking}</p>}
      <p className="mr-2 ml-auto flex items-center gap-1.5 text-sm text-muted-foreground">
        <span aria-hidden="true" className="size-3 rounded-[3px] bg-muted-foreground/30" />
        {T.busy}
      </p>
      <p className="text-sm text-muted-foreground">{T.timesIn(zoneLabel(zone))}</p>
    </div>
  );
}
