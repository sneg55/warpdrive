"use client";
import type React from "react";
import { FIELD_INPUT as FIELD } from "@/constants/formStyles";
import { useSyncedState } from "@/lib/useSyncedState";
import { cn } from "@/lib/utils";
import { maskEndTime, maskTime } from "./timeFormat";

interface TimePickerProps {
  value: string;
  onChange: (v: string) => void;
  onUncommittedChange?: (differs: boolean) => void;
  ariaLabel: string;
  endOfPeriod?: boolean;
  invalid?: boolean;
  ariaDescribedBy?: string;
}

export function TimePicker({
  value,
  onChange,
  onUncommittedChange,
  ariaLabel,
  endOfPeriod = false,
  invalid,
  ariaDescribedBy,
}: TimePickerProps): React.ReactNode {
  const [draft, setDraft] = useSyncedState(value);
  const mask = endOfPeriod ? maskEndTime : maskTime;

  function commit(): void {
    const masked = mask(draft);
    setDraft(masked);
    onUncommittedChange?.(false);
    if (masked !== value) onChange(masked);
  }

  return (
    <input
      aria-label={ariaLabel}
      aria-invalid={invalid}
      aria-describedby={ariaDescribedBy}
      inputMode="numeric"
      placeholder="h:mm"
      value={draft}
      onChange={(e) => {
        setDraft(e.target.value);
        onUncommittedChange?.(mask(e.target.value) !== value);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
      className={cn(FIELD, "w-24 aria-invalid:border-destructive")}
    />
  );
}
