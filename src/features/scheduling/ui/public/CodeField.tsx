"use client";
import type React from "react";
import { Button } from "@/components/ui/Button";
import { FormField } from "./FormField";
import type { FormRow } from "./inviteeDraft";
import { PUBLIC_STRINGS } from "./strings";

const T = PUBLIC_STRINGS.form;

export function CodeField({
  row,
  sentTo,
  problem,
  disabled,
  onChange,
  onResend,
  inputRef,
}: {
  row: FormRow;
  sentTo: string;
  problem: string | null;
  disabled: boolean;
  onChange: (value: string) => void;
  onResend: () => void;
  inputRef: React.Ref<HTMLInputElement>;
}): React.ReactNode {
  return (
    <div className="space-y-3 border-t pt-5">
      <p role="status" className="text-sm [overflow-wrap:anywhere]">
        {T.codeSent(sentTo)}
      </p>
      <FormField row={row} problem={problem} onChange={onChange} inputRef={inputRef} />
      <Button
        variant="ghost"
        onClick={onResend}
        disabled={disabled}
        className="-ml-2.5 h-11 px-2.5 text-link hover:text-link md:h-9"
      >
        {T.resendCode}
      </Button>
    </div>
  );
}
