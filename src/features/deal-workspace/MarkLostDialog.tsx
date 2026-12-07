"use client";
import { GraduationCap } from "lucide-react";
import type React from "react";
import { useState } from "react";
import { Combobox } from "@/components/ui/Combobox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/Textarea";
import { useDealActionError } from "@/features/deal-workspace/DealActionErrorProvider";
import { readCsrfToken } from "@/utils/csrfCookie";
import { markLostAction } from "./actions";

const NO_PRESET_REASON_LABEL = "No preset reason";
const PICK_REASON_LABEL = "Select a lost reason";
const COMMENT_ID = "mark-lost-comment";

export interface MarkLostDialogProps {
  dealId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  lostReasonOptions: Array<{ id: string; name: string }>;
  lostReasonRequired?: boolean;
  onSuccess: () => void;
}

export function MarkLostDialog({
  dealId,
  open,
  onOpenChange,
  lostReasonOptions,
  lostReasonRequired = false,
  onSuccess,
}: MarkLostDialogProps): React.ReactNode {
  const reportError = useDealActionError();
  const [reasonId, setReasonId] = useState("");
  const [comment, setComment] = useState("");
  const [pending, setPending] = useState(false);
  const reasonRequired = lostReasonRequired && lostReasonOptions.length > 0;
  const reasonMissing = reasonRequired && reasonId === "";

  function reset(): void {
    setReasonId("");
    setComment("");
  }

  function change(next: boolean): void {
    if (!next) reset();
    onOpenChange(next);
  }

  async function submit(): Promise<void> {
    setPending(true);
    const r = await markLostAction(
      {
        dealId,
        lostReasonId: reasonId === "" ? null : reasonId,
        lostReason: comment.trim() === "" ? null : comment.trim(),
      },
      readCsrfToken(),
    );
    setPending(false);
    if (r.ok) {
      reset();
      onOpenChange(false);
      onSuccess();
    } else {
      reportError(r.error.id);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Mark as Lost</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {lostReasonOptions.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                {reasonRequired ? "Lost reason (required)" : "Lost reason"}
              </span>
              <Combobox
                ariaLabel="Lost reason"
                value={reasonId}
                onChange={setReasonId}
                placeholder={reasonRequired ? PICK_REASON_LABEL : NO_PRESET_REASON_LABEL}
                options={[
                  ...(reasonRequired ? [] : [{ value: "", label: NO_PRESET_REASON_LABEL }]),
                  ...lostReasonOptions.map((r) => ({ value: r.id, label: r.name })),
                ]}
              />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <label htmlFor={COMMENT_ID} className="text-sm font-medium">
              Comments (optional)
            </label>
            <Textarea
              id={COMMENT_ID}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Manage lost reasons on the{" "}
            <a
              href="/settings/company/lost-reasons"
              className="text-primary underline underline-offset-2 hover:opacity-90"
            >
              company settings page
            </a>
            .
          </p>
          <div className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
            <GraduationCap className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Providing a lost reason can help you better understand trends or circumstances when
              you look back on your deal history.
            </span>
          </div>
        </div>
        <DialogFooter>
          <button
            type="button"
            onClick={() => change(false)}
            className="rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={pending || reasonMissing}
            onClick={() => void submit()}
            className="rounded-md bg-destructive px-3 py-1.5 text-sm font-medium text-destructive-foreground transition-[opacity,scale] duration-150 ease-out hover:opacity-90 active:not-disabled:scale-[0.96] disabled:opacity-50"
          >
            Mark as lost
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
