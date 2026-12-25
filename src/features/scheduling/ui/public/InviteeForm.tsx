"use client";
import { ArrowLeft } from "lucide-react";
import type React from "react";
import { useId, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  type FormRow,
  formRows,
  type InviteeDraft,
  type InviteeFields,
  problemWith,
} from "./inviteeDraft";
import { PUBLIC_STRINGS } from "./strings";
import { useFocusOnMount } from "./useFocusOnMount";
import { slotLabel, type VisitorClock, zoneWithOffset } from "./visitorTime";

const T = PUBLIC_STRINGS.form;

function FormField({
  row,
  problem,
  onChange,
}: {
  row: FormRow;
  problem: string | null;
  onChange: (value: string) => void;
}): React.ReactNode {
  const id = useId();
  const problemId = `${id}-problem`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium [overflow-wrap:anywhere]">
        {row.label}
        {row.required && <span className="text-muted-foreground"> *</span>}
      </label>
      <Input
        id={id}
        name={row.key}
        type={row.type}
        autoComplete={row.autoComplete}
        required={row.required}
        value={row.value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={problem !== null}
        aria-describedby={problem === null ? undefined : problemId}
        className="h-11 text-base aria-invalid:border-destructive md:h-10 md:text-sm"
      />
      {problem !== null && (
        <p id={problemId} role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

interface InviteeFormProps {
  fields: InviteeFields;
  start: string;
  clock: VisitorClock;
  draft: InviteeDraft;
  onDraftChange: (draft: InviteeDraft) => void;
  pending: boolean;
  failure: string | null;
  onBack: () => void;
  onSubmit: () => void;
}

export function InviteeForm(props: InviteeFormProps): React.ReactNode {
  const { fields, start, clock, draft, onDraftChange, pending, failure, onBack, onSubmit } = props;
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(new Map());
  const rows = formRows(fields, draft);
  const slot = slotLabel(start, clock);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending) return;
    const found = rows.flatMap((row): [string, string][] => {
      const problem = problemWith(row);
      return problem === null ? [] : [[row.key, problem]];
    });
    setProblems(new Map(found));
    const first = found[0];
    if (first === undefined) {
      onSubmit();
      return;
    }
    const control = event.currentTarget.elements.namedItem(first[0]);
    if (control instanceof HTMLElement) control.focus();
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-5 motion-safe:animate-in motion-safe:fade-in-0"
    >
      <div className="space-y-3">
        <Button
          variant="ghost"
          onClick={onBack}
          disabled={pending}
          className="-ml-2.5 h-11 px-2.5 text-link hover:text-link md:h-9"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          {T.changeTime}
        </Button>
        <div className="rounded-md bg-muted px-4 py-3">
          <p className="text-sm font-semibold">{slot}</p>
          <p className="text-sm text-muted-foreground">{zoneWithOffset(start, clock.zone)}</p>
        </div>
        <h2 ref={headingRef} tabIndex={-1} className="pt-1 text-base font-semibold outline-none">
          {T.heading}
        </h2>
      </div>
      {rows.map((row) => (
        <FormField
          key={row.key}
          row={row}
          problem={problems.get(row.key) ?? null}
          onChange={(value) => {
            onDraftChange(row.withValue(draft, value));
            setProblems((before) => new Map([...before].filter(([key]) => key !== row.key)));
          }}
        />
      ))}
      {failure !== null && (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending} className="h-11 w-full">
        {pending ? T.submitting : T.submit(slot)}
      </Button>
    </form>
  );
}
