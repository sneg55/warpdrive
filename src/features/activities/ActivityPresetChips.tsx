"use client";
import type React from "react";
import { useResolvedZone } from "@/lib/useViewerZone";
import { zonedCalendarDay } from "@/lib/zonedDay";
import {
  type ActivityDatePreset,
  activePreset,
  type PresetRange,
  presetRange,
} from "./activityDatePresets";

const CHIPS: { key: ActivityDatePreset; label: string }[] = [
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Today" },
  { key: "this_week", label: "This week" },
  { key: "todo", label: "To-do" },
];

export function ActivityPresetChips({
  from,
  to,
  onApply,
  now,
}: {
  from: string | null;
  to: string | null;
  onApply: (range: PresetRange) => void;
  now?: Date;
}): React.ReactNode {
  const zone = useResolvedZone();
  const today = zonedCalendarDay(now ?? new Date(), zone);
  const active = activePreset({ from, to }, today);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {CHIPS.map((chip) => (
        <button
          key={chip.key}
          type="button"
          aria-pressed={active === chip.key}
          onClick={() => onApply(presetRange(chip.key, today))}
          className={
            active === chip.key
              ? "rounded bg-accent px-3 py-1 text-sm font-medium text-accent-foreground transition-transform active:scale-[0.96]"
              : "rounded px-3 py-1 text-sm text-muted-foreground transition-transform hover:bg-accent/60 active:scale-[0.96]"
          }
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}
