"use client";
import type React from "react";
import { useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ERROR_IDS } from "@/constants/errorIds";
import { STRINGS } from "@/constants/strings";
import { settleAction } from "@/lib/actionFailure";
import { trpc } from "@/lib/trpc-client";
import { readCsrfToken } from "@/utils/csrfCookie";
import { deleteMailLabelAction } from "./mailLabelsActions";

interface MailLabelDeleteDialogProps {
  label: { id: string; name: string };
  onDeleted: () => Promise<void>;
  onClose: () => void;
}

export function MailLabelDeleteDialog({
  label,
  onDeleted,
  onClose,
}: MailLabelDeleteDialogProps): React.ReactNode {
  const usage = trpc.mailLabels.usage.useQuery({ id: label.id }, { staleTime: 0, gcTime: 0 });
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  async function confirm(): Promise<void> {
    setDeleting(true);
    setFailed(false);
    const result = await settleAction(() =>
      deleteMailLabelAction(readCsrfToken(), { id: label.id }),
    );
    if (!result.ok && result.error.id !== ERROR_IDS.GMAIL_MAIL_LABEL_NOT_FOUND) {
      setDeleting(false);
      setFailed(true);
      return;
    }
    await onDeleted();
    onClose();
  }

  function description(): string {
    if (failed) return STRINGS.inbox.errorDeleteLabel;
    if (usage.isError) return STRINGS.inbox.deleteLabelCountUnknown;
    if (usage.data === undefined) return STRINGS.inbox.deleteLabelCounting;
    return STRINGS.inbox.deleteLabelBody(usage.data.threads);
  }

  return (
    <ConfirmDialog
      open
      keepOpenOnConfirm
      destructive
      title={STRINGS.inbox.deleteLabelTitle(label.name)}
      description={description()}
      confirmLabel={STRINGS.inbox.deleteLabelConfirm}
      pending={deleting}
      confirmDisabled={usage.data === undefined && !usage.isError}
      onConfirm={() => void confirm()}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    />
  );
}
