"use client";
import { ArrowLeft } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CodeField } from "./CodeField";
import { FormField } from "./FormField";
import {
  codeRow,
  type FormRow,
  formRows,
  type InviteeDraft,
  type InviteeFields,
  problemWith,
} from "./inviteeDraft";
import { PUBLIC_STRINGS } from "./strings";
import { useFocusOnIncrease } from "./useFocusOnIncrease";
import { useFocusOnMount } from "./useFocusOnMount";
import { slotLabel, type VisitorClock, zoneWithOffset } from "./visitorTime";

const T = PUBLIC_STRINGS.form;

interface InviteeFormProps {
  fields: InviteeFields;
  start: string;
  clock: VisitorClock;
  draft: InviteeDraft;
  onDraftChange: (draft: InviteeDraft) => void;
  code:
    | { state: "unneeded" | "unsent" | "sending" }
    | { state: "sent"; times: number; resending: boolean };
  onResendCode: () => void;
  pending: boolean;
  failure: string | null;
  onBack: () => void;
  onSubmit: () => void;
}

export function InviteeForm(props: InviteeFormProps): React.ReactNode {
  const { fields, start, clock, draft, onDraftChange, failure, onBack, onSubmit } = props;
  const { code, onResendCode } = props;
  const sending = code.state === "sent" ? code.resending : code.state === "sending";
  const pending = props.pending || sending;
  const codeRef = useFocusOnIncrease<HTMLInputElement>(code.state === "sent" ? code.times : 0);
  const headingRef = useFocusOnMount<HTMLHeadingElement>();
  const [problems, setProblems] = useState<ReadonlyMap<string, string>>(new Map());
  const rows = formRows(fields, draft);
  const awaited = codeRow(draft);
  const slot = slotLabel(start, clock);
  const labels = {
    unneeded: T.submit(slot),
    unsent: T.sendCode,
    sending: T.sendingCode,
    sent: T.submit(slot),
  };

  function edit(row: FormRow, value: string): void {
    onDraftChange(row.withValue(draft, value));
    setProblems((before) => new Map([...before].filter(([key]) => key !== row.key)));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (pending) return;
    const asked = code.state === "sent" ? [...rows, awaited] : rows;
    const found = asked.flatMap((row): [string, string][] => {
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
          onChange={(value) => edit(row, value)}
        />
      ))}
      {code.state === "sent" && (
        <CodeField
          inputRef={codeRef}
          row={awaited}
          sentTo={draft.email.trim()}
          problem={problems.get(awaited.key) ?? null}
          disabled={pending}
          onChange={(value) => edit(awaited, value)}
          onResend={onResendCode}
        />
      )}
      {failure !== null && (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      )}
      <Button type="submit" disabled={pending} className="h-11 w-full">
        {props.pending ? T.submitting : labels[code.state]}
      </Button>
    </form>
  );
}
