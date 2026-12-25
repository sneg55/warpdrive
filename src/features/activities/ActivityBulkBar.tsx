"use client";
import type React from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BulkActionBar } from "@/components/data-table/BulkActionBar";
import type { BulkActivityProgress, BulkActivityRunKind } from "./useActivityBulkActions";
import { useDeletionCheck } from "./useDeletionCheck";

const BULK_BUTTON =
  "rounded-md border px-3 py-1 text-sm transition-transform hover:bg-accent active:scale-[0.96] disabled:opacity-50";

function bulkLabel(
  progress: BulkActivityProgress | null,
  kind: BulkActivityRunKind,
  idle: string,
  running: string,
): string {
  if (progress === null || progress.kind !== kind) return idle;
  return `${running} ${progress.done}/${progress.total}...`;
}

export function ActivityBulkBar({
  selected,
  progress,
  onClear,
  onMarkDone,
  onDelete,
}: {
  selected: ReadonlySet<string>;
  progress: BulkActivityProgress | null;
  onClear: () => void;
  onMarkDone: () => void;
  onDelete: (ids: string[]) => void;
}): React.ReactNode {
  const { checking, pending, check, close } = useDeletionCheck(onDelete);
  const busy = progress !== null || checking;
  const noun = pending?.ids.length === 1 ? "activity" : "activities";
  return (
    <BulkActionBar count={selected.size} onClear={onClear}>
      <button type="button" disabled={busy} onClick={onMarkDone} className={BULK_BUTTON}>
        {bulkLabel(progress, "markDone", "Mark done", "Marking done")}
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => void check([...selected])}
        className={BULK_BUTTON}
      >
        {bulkLabel(progress, "delete", "Delete", "Deleting")}
      </button>
      {pending !== null && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
          title={`Delete ${pending.ids.length} ${noun}?`}
          description={`${pending.consequence} This cannot be undone.`}
          confirmLabel={`Delete ${noun}`}
          destructive
          onConfirm={() => onDelete(pending.ids)}
        />
      )}
    </BulkActionBar>
  );
}
