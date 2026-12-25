"use client";
import type React from "react";
import { useCallback, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/Skeleton";
import type { SavedLink } from "../linkSummary";
import { LinkEditorForm } from "./LinkEditorForm";
import { SCHEDULER_STRINGS } from "./strings";
import { type LinkEditorMode, type LinkSeed, useLinkSeed } from "./useLinkSeed";

export type { LinkEditorMode };

const T = SCHEDULER_STRINGS.editor;

interface LinkEditorDialogProps {
  mode: LinkEditorMode;
  onClose: () => void;
  onSaved: (link: SavedLink) => void;
  onCloseAutoFocus?: (event: Event) => void;
}

function NotReady({ seed }: { seed: Exclude<LinkSeed, { state: "ready" }> }): React.ReactNode {
  if (seed.state === "loading") {
    return (
      <div role="status" aria-label={T.loading} className="flex-1 space-y-4 px-5 py-4">
        <Skeleton className="h-8 w-72" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-8 w-48" />
      </div>
    );
  }
  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 text-sm">
      <p>{seed.state === "gone" ? T.gone : T.loadFailed}</p>
      {seed.state === "failed" && (
        <Button variant="outline" size="sm" onClick={seed.tryAgain}>
          {SCHEDULER_STRINGS.tryAgain}
        </Button>
      )}
    </div>
  );
}

export function LinkEditorDialog({
  mode,
  onClose,
  onSaved,
  onCloseAutoFocus,
}: LinkEditorDialogProps): React.ReactNode {
  const seed = useLinkSeed(mode);
  const formState = useRef({ dirty: false, pending: false });
  const [confirming, setConfirming] = useState(false);
  const rememberState = useCallback((state: { dirty: boolean; pending: boolean }) => {
    formState.current = state;
  }, []);

  function requestClose(): void {
    if (formState.current.pending) return;
    if (formState.current.dirty) setConfirming(true);
    else onClose();
  }

  return (
    <>
      <Dialog
        open
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DialogContent
          onCloseAutoFocus={onCloseAutoFocus}
          aria-describedby={undefined}
          className="flex h-[min(90vh,52rem)] max-w-[min(72rem,calc(100vw-3rem))] flex-col gap-0 overflow-hidden bg-card p-0"
        >
          <DialogHeader className="border-b px-5 py-3">
            <DialogTitle className="text-base font-semibold">
              {mode.type === "create" ? T.createTitle[mode.kind] : T.editTitle}
            </DialogTitle>
          </DialogHeader>
          {seed.state === "ready" ? (
            <LinkEditorForm
              mode={mode}
              seed={seed}
              onChanged={rememberState}
              onCancel={requestClose}
              onSaved={(link) => {
                onSaved(link);
                onClose();
              }}
            />
          ) : (
            <NotReady seed={seed} />
          )}
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={T.discardTitle}
        description={T.discardBody}
        confirmLabel={T.discard}
        cancelLabel={T.keepEditing}
        destructive
        onConfirm={onClose}
      />
    </>
  );
}
