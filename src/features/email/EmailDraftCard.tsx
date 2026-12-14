"use client";

import type React from "react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { useMountedViewerZone } from "@/lib/useMountedViewerZone";
import { readCsrfToken } from "@/utils/csrfCookie";
import type { DraftSummary } from "./draftRepo";
import { deleteDraftAction } from "./folderActions";
import { formatTimelineEmailDate } from "./inboxDate";

interface EmailDraftCardProps {
  draft: DraftSummary;
  onResume?: (draft: DraftSummary) => void;
  onChanged: () => void;
}

export function EmailDraftCard({
  draft,
  onResume,
  onChanged,
}: EmailDraftCardProps): React.ReactNode {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const reportError = useActionError();
  const zone = useMountedViewerZone();

  async function discard(): Promise<void> {
    setPending(true);
    const res = await deleteDraftAction(readCsrfToken(), { draftId: draft.id });
    setPending(false);
    if (!res.ok) {
      reportError(res.error.id);
      return;
    }
    onChanged();
  }

  const recipients = draft.toEmails.join(", ");
  const subject = draft.subject !== null && draft.subject !== "" ? draft.subject : "(no subject)";

  return (
    <article className="rounded-md border border-dashed border-border bg-card">
      <div className="flex items-start justify-between gap-2 p-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              Draft
            </span>
            <h3 className="truncate text-sm font-semibold text-foreground">{subject}</h3>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            <span className="tabular-nums">
              {zone === null ? "" : formatTimelineEmailDate(draft.updatedAt, zone)}
            </span>
            {recipients !== "" && <span> · To: {recipients}</span>}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onResume !== undefined && (
            <button
              type="button"
              onClick={() => onResume(draft)}
              className="rounded px-2 py-1 text-xs text-muted-foreground transition-transform hover:bg-accent active:scale-[0.96]"
            >
              Continue
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded px-2 py-1 text-xs text-muted-foreground transition-transform hover:bg-accent active:scale-[0.96]"
          >
            Discard
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Discard this draft?"
        description="The draft and everything written in it are deleted. This cannot be undone."
        confirmLabel="Discard draft"
        destructive
        pending={pending}
        onConfirm={() => void discard()}
      />
    </article>
  );
}
