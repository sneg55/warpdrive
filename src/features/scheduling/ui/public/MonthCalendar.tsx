"use client";
import type React from "react";
import { useEffect, useRef } from "react";
import { labelDayButton } from "react-day-picker";
import { Calendar } from "@/components/ui/Calendar";
import { parseYmd, toYmd } from "@/components/ui/dateFormat";
import { PUBLIC_STRINGS } from "./strings";
import type { SlotPickerState } from "./useSlotPicker";
import { daysBetween, monthBeside } from "./visitorTime";

const T = PUBLIC_STRINGS.picker;
const MONDAY = 1;
const ISO_MONTH_LENGTH = 7;
const DAYS_IN_WEEK = 7;
const FREE_DAY =
  "[&>button]:bg-link/10 [&>button]:font-semibold [&>button]:text-link [&>button]:hover:bg-link/20";

type Direction = 1 | -1;

const MOVES: ReadonlyMap<string, { direction: Direction; everyDays: number | null }> = new Map([
  ["ArrowRight", { direction: 1, everyDays: 1 }],
  ["ArrowLeft", { direction: -1, everyDays: 1 }],
  ["ArrowDown", { direction: 1, everyDays: DAYS_IN_WEEK }],
  ["ArrowUp", { direction: -1, everyDays: DAYS_IN_WEEK }],
  ["PageDown", { direction: 1, everyDays: null }],
  ["PageUp", { direction: -1, everyDays: null }],
]);

const firstDay = (month: string): Date | undefined => parseYmd(`${month}-01`) ?? undefined;
const dateOf = (day: string | null): Date | undefined =>
  day === null ? undefined : (parseYmd(day) ?? undefined);

function directionOut(key: string, from: string, freeDays: string[]): Direction | null {
  const move = MOVES.get(key);
  if (move === undefined) return null;
  const { direction, everyDays } = move;
  const staysInMonth =
    everyDays !== null &&
    freeDays.some((day) => {
      const distance = daysBetween(from, day) * direction;
      return distance > 0 && distance % everyDays === 0;
    });
  return staysInMonth ? null : direction;
}

export function MonthCalendar({ picker }: { picker: SlotPickerState }): React.ReactNode {
  const { months, days, day, today, loading, showDay, showMonth } = picker;
  const shown = months?.shown ?? null;
  const groupRef = useRef<HTMLFieldSetElement>(null);
  const arrival = useRef<{ month: string; direction: Direction } | null>(null);

  useEffect(() => {
    const group = groupRef.current;
    if (arrival.current === null || loading || arrival.current.month !== shown) return;
    const free = [...days.keys()].sort();
    const target = arrival.current.direction === 1 ? free[0] : free.at(-1);
    arrival.current = null;
    if (target === undefined || document.activeElement !== group) return;
    group?.querySelector<HTMLButtonElement>(`[data-day="${target}"] button`)?.focus();
  }, [loading, shown, days]);

  if (months === null) return null;
  const { first, last } = months;
  const isFree = (date: Date): boolean => days.has(toYmd(date));

  function goBeside(direction: Direction): void {
    if (shown === null) return;
    const month = monthBeside(shown, direction);
    if (month < first || month > last) return;
    arrival.current = { month, direction };
    groupRef.current?.focus();
    showMonth(month);
  }

  return (
    <fieldset
      ref={groupRef}
      aria-label={T.calendar}
      tabIndex={-1}
      onKeyDown={(event) => {
        const move = MOVES.get(event.key);
        if (move === undefined || event.target !== event.currentTarget) return;
        event.preventDefault();
        goBeside(move.direction);
      }}
      className="min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:-mx-2.5"
    >
      <Calendar
        mode="single"
        required
        weekStartsOn={MONDAY}
        month={firstDay(months.shown)}
        startMonth={firstDay(first)}
        endMonth={firstDay(last)}
        today={dateOf(today)}
        selected={dateOf(day)}
        onSelect={(date) => showDay(toYmd(date))}
        onMonthChange={(date) => showMonth(toYmd(date).slice(0, ISO_MONTH_LENGTH))}
        onDayKeyDown={(date, _modifiers, event) => {
          if (event.shiftKey) return;
          const direction = directionOut(event.key, toYmd(date), [...days.keys()]);
          if (direction !== null) goBeside(direction);
        }}
        disabled={(date) => !isFree(date)}
        modifiers={{ free: (date) => isFree(date) && toYmd(date) !== day }}
        modifiersClassNames={{ free: FREE_DAY }}
        labels={{
          labelDayButton: (date, modifiers, options, dateLib) => {
            const label = labelDayButton(date, modifiers, options, dateLib);
            return isFree(date) ? T.dayWithTimes(label) : label;
          },
        }}
      />
    </fieldset>
  );
}
