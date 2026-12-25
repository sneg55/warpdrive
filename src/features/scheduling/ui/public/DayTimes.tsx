"use client";
import type React from "react";
import { useId, useRef } from "react";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/utils";
import { PUBLIC_STRINGS, slotsFailureMessage } from "./strings";
import type { SlotPickerState } from "./useSlotPicker";
import { dayLabel, timeLabel, type VisitorClock } from "./visitorTime";

const T = PUBLIC_STRINGS.picker;
const SKELETON_KEYS = ["a", "b", "c"] as const;
const TIME_GRID = "grid grid-cols-3 gap-2 md:grid-cols-1";

function statusOf({ loading, failure, days, day }: SlotPickerState): string {
  if (loading) return T.loading;
  if (failure !== null) return "";
  if (days.size === 0) return T.empty;
  return day === null ? T.pickDay : dayLabel(day);
}

export function DayTimes({
  picker,
  clock,
  onPick,
}: {
  picker: SlotPickerState;
  clock: VisitorClock;
  onPick: (start: string) => void;
}): React.ReactNode {
  const statusId = useId();
  const statusRef = useRef<HTMLParagraphElement>(null);
  const { day, days, failure, loading, tryAgain } = picker;
  const starts = day === null ? [] : (days.get(day) ?? []);
  return (
    <div>
      <p
        id={statusId}
        ref={statusRef}
        tabIndex={-1}
        role="status"
        className={cn(
          "text-sm outline-none",
          loading ? "sr-only" : "md:flex md:min-h-11 md:items-center",
          day === null ? "text-muted-foreground" : "pb-3 font-semibold md:pb-0",
        )}
      >
        {statusOf(picker)}
      </p>
      {loading && (
        <div className={TIME_GRID} aria-hidden="true">
          {SKELETON_KEYS.map((key) => (
            <Skeleton key={key} className="h-11 motion-reduce:animate-none" />
          ))}
        </div>
      )}
      {failure !== null && (
        <Alert variant="destructive">
          <AlertDescription className="space-y-3">
            <p>{slotsFailureMessage(failure)}</p>
            <Button
              variant="outline"
              onClick={() => {
                statusRef.current?.focus();
                tryAgain();
              }}
              className="h-11 text-foreground md:h-9"
            >
              {PUBLIC_STRINGS.tryAgain}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {starts.length > 0 && (
        <ul
          key={day}
          aria-labelledby={statusId}
          className={cn(
            TIME_GRID,
            "motion-safe:animate-in motion-safe:fade-in-0 md:-mx-1 md:max-h-80 md:overflow-y-auto md:p-1",
          )}
        >
          {starts.map((start) => (
            <li key={start}>
              <Button
                variant="outline"
                onClick={() => onPick(start)}
                className="h-auto min-h-11 w-full px-2 py-1 leading-tight whitespace-normal tabular-nums hover:border-ring"
              >
                {timeLabel(start, clock)}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
