"use client";
import { Plus, X } from "lucide-react";
import type React from "react";
import { useId, useRef } from "react";
import { Button } from "@/components/ui/Button";
import { TimePicker } from "@/components/ui/TimePicker";
import type { IsoWeekday } from "@/constants/scheduling";
import { CopyHoursMenu } from "./CopyHoursMenu";
import { FIELD_ATTRIBUTE, Problem } from "./Field";
import { newWindow, nextWindow, WEEKDAYS, type WeekDraft, type WindowDraft } from "./linkDraft";
import type { LinkProblems } from "./linkProblems";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.hours;

function DayHours({
  day,
  windows,
  problem,
  onChange,
  onUncommittedChange,
  onCopy,
}: {
  day: IsoWeekday;
  windows: WindowDraft[];
  problem: string | undefined;
  onChange: (windows: WindowDraft[]) => void;
  onUncommittedChange: (differs: boolean) => void;
  onCopy: (to: IsoWeekday[]) => void;
}): React.ReactNode {
  const name = T.dayNames[day];
  const problemId = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const shared = {
    onUncommittedChange,
    invalid: problem !== undefined,
    ariaDescribedBy: problem === undefined ? undefined : problemId,
  };

  function change(key: string, patch: Partial<WindowDraft>): void {
    onChange(windows.map((window) => (window.key === key ? { ...window, ...patch } : window)));
  }

  function remove(key: string): void {
    addRef.current?.focus();
    onChange(windows.filter((window) => window.key !== key));
  }

  return (
    <fieldset
      aria-label={name}
      className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-start gap-x-2 py-2"
      {...{ [FIELD_ATTRIBUTE]: "" }}
    >
      <span className="py-1.5 text-sm font-medium">{name}</span>
      <div className="space-y-2">
        {windows.length === 0 && (
          <p className="py-1.5 text-sm text-muted-foreground">{T.unavailable}</p>
        )}
        {windows.map(({ key, from, to }) => (
          <div key={key} className="flex items-center gap-2">
            <TimePicker
              value={from}
              onChange={(next) => change(key, { from: next })}
              ariaLabel={T.from(name)}
              {...shared}
            />
            <span className="text-sm text-muted-foreground">{T.toWord}</span>
            <TimePicker
              value={to}
              onChange={(next) => change(key, { to: next })}
              ariaLabel={T.to(name)}
              endOfPeriod
              {...shared}
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label={T.remove(name, from)}
              onClick={() => remove(key)}
              className="w-8 px-0 text-muted-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ))}
        {problem !== undefined && <Problem id={problemId}>{problem}</Problem>}
      </div>
      <div className="flex">
        <Button
          ref={addRef}
          variant="ghost"
          size="sm"
          aria-label={T.add(name)}
          title={T.add(name)}
          onClick={() => onChange([...windows, nextWindow(windows)])}
          className="w-8 px-0 text-muted-foreground"
        >
          <Plus className="size-4" aria-hidden="true" />
        </Button>
        <CopyHoursMenu day={day} onCopy={onCopy} />
      </div>
    </fieldset>
  );
}

export function WeeklyHoursField({
  week,
  dayProblems,
  weekProblem,
  onChange,
  onUncommittedChange,
}: {
  week: WeekDraft;
  dayProblems: LinkProblems["days"];
  weekProblem: string | undefined;
  onChange: (week: WeekDraft) => void;
  onUncommittedChange: (differs: boolean) => void;
}): React.ReactNode {
  function copy(from: IsoWeekday, days: IsoWeekday[]): void {
    const next = { ...week };
    for (const day of days) next[day] = week[from].map((w) => newWindow(w.from, w.to));
    onChange(next);
  }

  return (
    <div {...{ [FIELD_ATTRIBUTE]: "" }}>
      <h3 className="text-sm font-medium">{T.heading}</h3>
      <div className="divide-y">
        {WEEKDAYS.map((day) => (
          <DayHours
            key={day}
            day={day}
            windows={week[day]}
            problem={dayProblems[day]}
            onChange={(windows) => onChange({ ...week, [day]: windows })}
            onUncommittedChange={onUncommittedChange}
            onCopy={(days) => copy(day, days)}
          />
        ))}
      </div>
      {weekProblem !== undefined && <Problem>{weekProblem}</Problem>}
    </div>
  );
}
