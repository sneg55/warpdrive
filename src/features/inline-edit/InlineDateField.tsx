"use client";
import type React from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { formatMediumDate } from "@/lib/formatDate";
import { InlineEditFooter } from "./InlineEditFooter";
import { InlineFieldShell } from "./InlineFieldShell";
import { saveErrorMessage } from "./saveError";
import type { InlineSaveFn } from "./useInlineEditField";
import { useInlineEditField } from "./useInlineEditField";

interface InlineDateFieldProps {
  label: string;
  value: string | null;
  onSave: InlineSaveFn<string | null>;
}

export function InlineDateField({ label, value, onSave }: InlineDateFieldProps): React.ReactNode {
  const f = useInlineEditField(value);
  const dirty = f.draft !== value;

  const editor = f.editing ? (
    <div>
      <DatePicker
        ariaLabel={label}
        value={f.draft}
        onChange={f.setDraft}
        placeholder="Set date"
        defaultOpen
        formatLabel={formatMediumDate}
        triggerClassName="flex h-8 w-full items-center rounded border border-field-border bg-card px-2 text-left text-sm"
      />
      <InlineEditFooter
        onCancel={f.cancel}
        onSave={() => f.commit(onSave)}
        saveDisabled={!dirty}
        pending={f.pending}
      />
    </div>
  ) : null;

  return (
    <div className="min-w-0">
      {f.error !== null && !f.editing ? (
        <span className="text-xs text-destructive">{saveErrorMessage(f.error)}</span>
      ) : null}
      <InlineFieldShell
        label={label}
        editing={f.editing}
        onStartEdit={f.start}
        value={value !== null ? formatMediumDate(value) : null}
        emptyPrompt="Set date"
      >
        {editor}
      </InlineFieldShell>
    </div>
  );
}
