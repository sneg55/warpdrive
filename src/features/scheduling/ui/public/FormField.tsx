"use client";
import type React from "react";
import { useId } from "react";
import { Input } from "@/components/ui/Input";
import type { FormRow } from "./inviteeDraft";

export function FormField({
  row,
  problem,
  onChange,
  inputRef,
}: {
  row: FormRow;
  problem: string | null;
  onChange: (value: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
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
        ref={inputRef}
        id={id}
        name={row.key}
        type={row.type}
        inputMode={row.inputMode}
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
