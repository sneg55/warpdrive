"use client";
import { X } from "lucide-react";
import type React from "react";
import { useRef } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { OfferedTimes } from "./GridDay";
import { WARNING_TONE } from "./Notice";
import { rangeIn, whenIn } from "./ownerTime";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.grid;

function Mark({ children }: { children: string }): React.ReactNode {
  return <span className={cn(WARNING_TONE, "rounded px-1.5 py-0.5 text-xs")}>{children}</span>;
}

export function ChosenTimes({ times }: { times: OfferedTimes }): React.ReactNode {
  const { zone, now, starts, durationMinutes, crowded, clashing, onToggle } = times;
  const headingRef = useRef<HTMLParagraphElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const heading = starts.length === 0 ? T.noneChosen : T.chosen(starts.length);

  function remove(start: string, index: number): void {
    const buttons = [...(listRef.current?.querySelectorAll("button") ?? [])];
    const neighbour = buttons[index + 1] ?? buttons[index - 1] ?? headingRef.current;
    neighbour?.focus();
    onToggle(start);
  }

  return (
    <div className="space-y-2">
      <p ref={headingRef} tabIndex={-1} className="text-sm font-medium outline-none">
        {heading}
      </p>
      {starts.length > 0 && (
        <ul
          ref={listRef}
          aria-label={heading}
          className="grid max-h-28 grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto text-sm"
        >
          {starts.map((start, index) => (
            <li key={start} className="flex min-w-0 items-start gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 py-1">
                <span className="tabular-nums">{rangeIn(start, durationMinutes, zone)}</span>
                {crowded.has(start) && <Mark>{T.overlaps}</Mark>}
                {clashing.has(start) && <Mark>{T.clash}</Mark>}
                {Date.parse(start) <= now.getTime() && (
                  <span className="text-xs text-muted-foreground">{T.passed}</span>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                aria-label={T.remove(whenIn(start, zone, now))}
                onClick={() => remove(start, index)}
                className="ml-auto size-7 shrink-0 p-0 text-muted-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
