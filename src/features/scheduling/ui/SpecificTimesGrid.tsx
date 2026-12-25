"use client";
import type React from "react";
import { useRef, useState } from "react";
import { AgendaDayHeader } from "@/app/(app)/activities/calendar/AgendaDayHeader";
import { TimeGutter } from "@/app/(app)/activities/calendar/TimeGutter";
import { SCHEDULING_LIMITS } from "@/constants/scheduling";
import { DEFAULT_START_HOUR } from "@/features/activities/agendaScroll";
import { stepAnchorIso } from "@/features/activities/calendarView";
import { useLocalNow } from "@/features/activities/useLocalNow";
import { AGENDA_GRID_COLS, HOUR_HEIGHT_PX } from "@/features/activities/weekAgenda";
import { useIsomorphicLayoutEffect } from "@/lib/useIsomorphicLayoutEffect";
import { cn } from "@/lib/utils";
import { ChosenTimes } from "./ChosenTimes";
import { FIELD_ATTRIBUTE, Problem } from "./Field";
import { GridDay, type OfferedTimes } from "./GridDay";
import { WARNING_TONE } from "./Notice";
import { dayOf } from "./public/visitorTime";
import { SCHEDULER_STRINGS } from "./strings";
import { useOwnerBusy } from "./useOwnerBusy";
import { WeekToolbar } from "./WeekToolbar";
import {
  CELLS_PER_DAY,
  meetingBlockOn,
  overlappingStarts,
  startsRunningInto,
  weekOf,
} from "./weekTimes";

const T = SCHEDULER_STRINGS.grid;
const DEFAULT_CELL = DEFAULT_START_HOUR * 2;
const ROOM_FOR_HOUR_LABEL_PX = 10;
const STEPS: Record<string, [day: number, cell: number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

interface SpecificTimesGridProps {
  linkId: string | null;
  zone: string;
  durationMinutes: number;
  starts: string[];
  problem: string | undefined;
  onChange: (starts: string[]) => void;
}

const clamp = (value: number, last: number) => Math.min(last, Math.max(0, value));
const mondayOf = (start: string, zone: string) => weekOf(dayOf(start, zone))[0] ?? "";

export function SpecificTimesGrid(props: SpecificTimesGridProps): React.ReactNode {
  const now = useLocalNow();
  return now === null ? null : <WeekOfTimes {...props} now={now} />;
}

function WeekOfTimes({
  linkId,
  zone,
  durationMinutes,
  starts,
  problem,
  onChange,
  now,
}: SpecificTimesGridProps & { now: Date }): React.ReactNode {
  const isAhead = (start: string) => Date.parse(start) > now.getTime();
  const [openedWith] = useState(starts);
  const [pickedWeek, setPickedWeek] = useState<string | null>(null);
  const [active, setActive] = useState<{ day: number; cell: number } | null>(null);
  const [refusedAnother, setRefusedAnother] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const today = dayOf(now.toISOString(), zone);
  const anchor = pickedWeek ?? dayOf(openedWith.find(isAhead) ?? now.toISOString(), zone);
  const days = weekOf(anchor);
  const shownWeek = days[0] ?? anchor;
  const upcoming = starts.filter(isAhead);
  const weeks = [...new Set([shownWeek, ...upcoming.map((start) => mondayOf(start, zone))])];
  const { busy, checking, warning } = useOwnerBusy({ weeks, zone, linkId });
  const clashing = new Set(startsRunningInto(upcoming, durationMinutes, busy));
  const full = starts.length >= SCHEDULING_LIMITS.offeredStartsMax;
  const focusStop = active ?? { day: Math.max(0, days.indexOf(today)), cell: DEFAULT_CELL };

  const scrolledWeek = useRef<string | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (scrollRef.current === null || scrolledWeek.current === shownWeek) return;
    scrolledWeek.current = shownWeek;
    const tops = starts
      .filter((start) => mondayOf(start, zone) === shownWeek)
      .flatMap((start) => {
        const block = meetingBlockOn(dayOf(start, zone), zone, start, durationMinutes);
        return block === null ? [] : [block.topPx];
      });
    const top = Math.min(DEFAULT_START_HOUR * HOUR_HEIGHT_PX, ...tops);
    scrollRef.current.scrollTop = top - ROOM_FOR_HOUR_LABEL_PX;
  }, [shownWeek, starts, zone, durationMinutes]);

  function toggle(start: string): void {
    const chosen = starts.includes(start);
    setRefusedAnother(!chosen && full);
    if (chosen) onChange(starts.filter((other) => other !== start));
    else if (!full) onChange([...starts, start].sort());
  }

  function move(event: React.KeyboardEvent, from: { day: number; cell: number }): void {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const day = clamp(from.day + step[0], days.length - 1);
    const cell = clamp(from.cell + step[1], CELLS_PER_DAY - 1);
    scrollRef.current?.querySelector<HTMLElement>(`[data-cell="${day}-${cell}"]`)?.focus();
  }

  const crowded = overlappingStarts(upcoming, durationMinutes);
  const chosen = { starts, durationMinutes, crowded, clashing };
  const times: OfferedTimes = { ...chosen, zone, now, busy, onToggle: toggle };

  return (
    <section aria-label={T.heading} className="flex h-full min-h-0 flex-col gap-3">
      <WeekToolbar
        days={days}
        zone={zone}
        checking={checking}
        atStart={days.includes(today) || shownWeek < today}
        onStep={(direction) => setPickedWeek(stepAnchorIso("week", anchor, direction))}
      />
      {warning !== null && <p className={cn(WARNING_TONE, "rounded-md p-2 text-sm")}>{warning}</p>}
      <div
        ref={scrollRef}
        data-times-scroll
        className="relative min-h-56 flex-1 scroll-pt-7 overflow-y-auto rounded-md border border-border bg-card"
      >
        <div
          className="sticky top-0 z-40 grid border-b border-border bg-card"
          style={{ gridTemplateColumns: AGENDA_GRID_COLS }}
        >
          <div className="bg-muted/40" />
          {days.map((day) => (
            <AgendaDayHeader key={day} iso={day} today={day === today} />
          ))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: AGENDA_GRID_COLS }}>
          <TimeGutter />
          {days.map((day, index) => (
            <GridDay
              key={day}
              day={day}
              dayIndex={index}
              times={times}
              activeCell={index === focusStop.day ? focusStop.cell : null}
              onActivate={(cell) => setActive({ day: index, cell })}
              onKeyDown={(event, cell) => move(event, { day: index, cell })}
            />
          ))}
        </div>
      </div>
      <div className="space-y-2" {...{ [FIELD_ATTRIBUTE]: "" }}>
        <p role="status" className="text-sm text-destructive empty:hidden">
          {refusedAnother && full ? T.full : ""}
        </p>
        {clashing.size > 0 && (
          <p className={cn(WARNING_TONE, "rounded-md px-2 py-1.5 text-sm")}>
            {T.clashes(clashing.size)}
          </p>
        )}
        {problem !== undefined && <Problem>{problem}</Problem>}
        <ChosenTimes times={times} />
      </div>
    </section>
  );
}
