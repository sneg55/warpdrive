"use client";
import { Plus, X } from "lucide-react";
import type React from "react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { type InviteeField, SCHEDULING_LIMITS } from "@/constants/scheduling";
import { FIELD_ATTRIBUTE, Problem } from "./Field";
import { useFocusOnMount } from "./public/useFocusOnMount";
import { SCHEDULER_STRINGS } from "./strings";

const T = SCHEDULER_STRINGS.invitee;

function Question({
  field,
  position,
  problem,
  isNew,
  onChange,
  onRemove,
}: {
  field: InviteeField;
  position: number;
  problem: string | undefined;
  isNew: boolean;
  onChange: (patch: Partial<InviteeField>) => void;
  onRemove: () => void;
}): React.ReactNode {
  const id = useId();
  const inputRef = useFocusOnMount<HTMLInputElement>(isNew);
  return (
    <li className="space-y-1.5" {...{ [FIELD_ATTRIBUTE]: "" }}>
      <div className="flex items-center gap-2">
        <Input
          ref={inputRef}
          aria-label={T.label(position)}
          aria-invalid={problem !== undefined}
          aria-describedby={problem === undefined ? undefined : id}
          autoComplete="off"
          value={field.label}
          onChange={(event) => onChange({ label: event.target.value })}
          className="min-w-0 flex-1 aria-invalid:border-destructive"
        />
        <span className="text-xs text-muted-foreground" aria-hidden="true">
          {T.required}
        </span>
        <Switch
          checked={field.required}
          onCheckedChange={(required) => onChange({ required })}
          label={T.requiredFor(position)}
        />
        <Button
          variant="ghost"
          size="sm"
          aria-label={T.remove(position)}
          onClick={onRemove}
          className="w-8 px-0 text-muted-foreground"
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>
      {problem !== undefined && <Problem id={id}>{problem}</Problem>}
    </li>
  );
}

export function InviteeFieldsEditor({
  fields,
  problems,
  onChange,
}: {
  fields: InviteeField[];
  problems: Record<string, string>;
  onChange: (fields: InviteeField[]) => void;
}): React.ReactNode {
  const addRef = useRef<HTMLButtonElement>(null);
  const [added, setAdded] = useState<string | null>(null);

  function add(): void {
    const id = crypto.randomUUID();
    setAdded(id);
    onChange([...fields, { id, label: "", required: false }]);
  }

  function remove(id: string): void {
    addRef.current?.focus();
    onChange(fields.filter((field) => field.id !== id));
  }

  return (
    <div className="space-y-2">
      <div>
        <h3 className="text-sm font-medium">{T.heading}</h3>
        <p className="text-xs text-muted-foreground">{T.hint}</p>
      </div>
      {fields.length > 0 && (
        <ul className="space-y-2">
          {fields.map((field, index) => (
            <Question
              key={field.id}
              field={field}
              position={index + 1}
              problem={problems[field.id]}
              isNew={field.id === added}
              onChange={(patch) =>
                onChange(
                  fields.map((other) => (other.id === field.id ? { ...other, ...patch } : other)),
                )
              }
              onRemove={() => remove(field.id)}
            />
          ))}
        </ul>
      )}
      <Button
        ref={addRef}
        variant="outline"
        size="sm"
        disabled={fields.length >= SCHEDULING_LIMITS.inviteeFieldsMax}
        onClick={add}
      >
        <Plus className="size-4" aria-hidden="true" />
        {T.add}
      </Button>
    </div>
  );
}
