"use client";
import type React from "react";
import { Combobox } from "@/components/ui/Combobox";
import { DatePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Field, TextField } from "./Field";
import { NOTICE_UNITS } from "./linkDraft";
import { zoneOptions } from "./public/ZoneSelect";
import { SCHEDULER_STRINGS } from "./strings";
import type { LinkForm } from "./useLinkForm";
import { WeeklyHoursField } from "./WeeklyHoursField";

const T = SCHEDULER_STRINGS.fields;

const UNIT_OPTIONS = NOTICE_UNITS.map((unit) => ({ value: unit, label: T.noticeUnits[unit] }));

function OpenDay({
  label,
  problem,
  value,
  onChange,
}: {
  label: string;
  problem: string | undefined;
  value: string | null;
  onChange: (value: string | null) => void;
}): React.ReactNode {
  return (
    <Field label={label} problem={problem} labelsControl={false}>
      {({ invalid, describedBy }) => (
        <DatePicker
          ariaLabel={label}
          invalid={invalid}
          ariaDescribedBy={describedBy}
          placeholder={T.anyDay}
          value={value}
          onChange={onChange}
        />
      )}
    </Field>
  );
}

function Notice({ form }: { form: LinkForm }): React.ReactNode {
  const { draft, change, problems } = form;
  return (
    <Field label={T.notice} problem={problems.fields.minimumNoticeMinutes}>
      {({ id, invalid, describedBy }) => (
        <div className="flex gap-2">
          <Input
            id={id}
            value={draft.notice}
            autoComplete="off"
            inputMode="numeric"
            onChange={(event) => change({ notice: event.target.value })}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className="w-16 tabular-nums aria-invalid:border-destructive"
          />
          <Select
            ariaLabel={T.noticeUnit}
            value={draft.noticeUnit}
            onChange={(value) => {
              const noticeUnit = NOTICE_UNITS.find((unit) => unit === value);
              if (noticeUnit !== undefined) change({ noticeUnit });
            }}
            options={UNIT_OPTIONS}
            triggerClassName="w-28"
          />
        </div>
      )}
    </Field>
  );
}

export function GeneralFields({ form }: { form: LinkForm }): React.ReactNode {
  const { draft, change, problems } = form;
  const { fields, days } = problems;
  return (
    <div className="space-y-5">
      <Field label={T.timeZone} problem={fields.timeZone} labelsControl={false}>
        {({ invalid, describedBy }) => (
          <Combobox
            ariaLabel={T.timeZone}
            invalid={invalid}
            ariaDescribedBy={describedBy}
            value={draft.timeZone}
            onChange={(timeZone) => change({ timeZone })}
            options={zoneOptions(draft.timeZone)}
            triggerClassName="max-w-72"
          />
        )}
      </Field>
      <WeeklyHoursField
        week={draft.week}
        dayProblems={days}
        weekProblem={fields.weeklyHours}
        onChange={(week) => change({ week })}
        onUncommittedChange={form.setTimeUncommitted}
      />
      <div className="grid grid-cols-2 items-start gap-x-6 gap-y-4">
        <Notice form={form} />
        <TextField
          numeric
          label={T.daysAhead}
          problem={fields.daysAhead}
          value={draft.daysAhead}
          onChange={(daysAhead) => change({ daysAhead })}
        />
        <TextField
          numeric
          label={T.bufferBefore}
          problem={fields.bufferBeforeMinutes}
          value={draft.bufferBefore}
          onChange={(bufferBefore) => change({ bufferBefore })}
        />
        <TextField
          numeric
          label={T.bufferAfter}
          problem={fields.bufferAfterMinutes}
          value={draft.bufferAfter}
          onChange={(bufferAfter) => change({ bufferAfter })}
        />
        <OpenDay
          label={T.openFrom}
          problem={fields.openFrom}
          value={draft.openFrom}
          onChange={(openFrom) => change({ openFrom })}
        />
        <OpenDay
          label={T.openUntil}
          problem={fields.openUntil}
          value={draft.openUntil}
          onChange={(openUntil) => change({ openUntil })}
        />
      </div>
    </div>
  );
}
