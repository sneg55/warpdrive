"use client";
import type React from "react";
import { useId } from "react";
import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { cn } from "@/lib/utils";
import { useFocusOnMount } from "./public/useFocusOnMount";

export const FIELD_ATTRIBUTE = "data-link-field";
export const PROBLEM_ATTRIBUTE = "data-link-problem";

export function Problem({
  id,
  children,
}: {
  id?: string;
  children: React.ReactNode;
}): React.ReactNode {
  return (
    <p
      id={id}
      tabIndex={-1}
      {...{ [PROBLEM_ATTRIBUTE]: "" }}
      className="text-sm text-destructive outline-none"
    >
      {children}
    </p>
  );
}

interface ControlProps {
  id: string;
  invalid: boolean;
  describedBy: string | undefined;
}

export function Field({
  label,
  hint,
  problem,
  className,
  labelsControl = true,
  children,
}: {
  label: string;
  hint?: string;
  problem: string | undefined;
  className?: string;
  labelsControl?: boolean;
  children: (control: ControlProps) => React.ReactNode;
}): React.ReactNode {
  const id = useId();
  const hintId = `${id}-hint`;
  const problemId = `${id}-problem`;
  const invalid = problem !== undefined;
  const described = [hint === undefined ? "" : hintId, invalid ? problemId : ""].filter(Boolean);
  return (
    <div className={cn("space-y-1.5", className)} {...{ [FIELD_ATTRIBUTE]: "" }}>
      {labelsControl ? (
        <label htmlFor={id} className="block text-sm font-medium">
          {label}
        </label>
      ) : (
        <span className="block text-sm font-medium">{label}</span>
      )}
      {children({
        id,
        invalid,
        describedBy: described.length === 0 ? undefined : described.join(" "),
      })}
      {hint !== undefined && (
        <p id={hintId} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {invalid && <Problem id={problemId}>{problem}</Problem>}
    </div>
  );
}

interface TextFieldProps {
  label: string;
  hint?: string;
  problem: string | undefined;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function TextField({
  value,
  onChange,
  numeric = false,
  focusFirst = false,
  ...field
}: TextFieldProps & { numeric?: boolean; focusFirst?: boolean }): React.ReactNode {
  const inputRef = useFocusOnMount<HTMLInputElement>(focusFirst);
  return (
    <Field {...field}>
      {({ id, invalid, describedBy }) => (
        <Input
          ref={inputRef}
          id={id}
          value={value}
          autoComplete="off"
          inputMode={numeric ? "numeric" : undefined}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className={cn("aria-invalid:border-destructive", numeric && "w-24 tabular-nums")}
        />
      )}
    </Field>
  );
}

export function LongTextField({ value, onChange, ...field }: TextFieldProps): React.ReactNode {
  return (
    <Field {...field}>
      {({ id, invalid, describedBy }) => (
        <Textarea
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="min-h-16 bg-transparent px-2.5 py-1.5 aria-invalid:border-destructive"
        />
      )}
    </Field>
  );
}
