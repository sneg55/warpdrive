"use client";
import type React from "react";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Skeleton } from "@/components/ui/Skeleton";
import { DayTimes } from "./DayTimes";
import { MonthCalendar } from "./MonthCalendar";
import { PUBLIC_STRINGS } from "./strings";
import { useFocusOnMount } from "./useFocusOnMount";
import type { SlotPickerState } from "./useSlotPicker";
import { ZoneSelect } from "./ZoneSelect";

export function SlotPicker({
  picker,
  notice,
  onPick,
  takesFocus = false,
}: {
  picker: SlotPickerState;
  notice: string | null;
  onPick: (start: string) => void;
  takesFocus?: boolean;
}): React.ReactNode {
  const headingRef = useFocusOnMount<HTMLHeadingElement>(takesFocus);
  const { clock, setZone } = picker;
  return (
    <section className="space-y-4">
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold outline-none">
        {PUBLIC_STRINGS.picker.heading}
      </h2>
      {notice !== null && (
        <Alert variant="destructive">
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}
      {clock === null ? (
        <Skeleton className="h-96 motion-reduce:animate-none" />
      ) : (
        <>
          <ZoneSelect zone={clock.zone} onChange={setZone} />
          <div className="flex flex-col gap-4 md:flex-row md:gap-6">
            <div className="min-w-0 md:flex-1">
              <MonthCalendar picker={picker} />
            </div>
            <div className="min-w-0 md:w-40 md:shrink-0 lg:w-48">
              <DayTimes picker={picker} clock={clock} onPick={onPick} />
            </div>
          </div>
        </>
      )}
    </section>
  );
}
