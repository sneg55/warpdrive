"use client";
import type React from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";

const ONE_LEAD_DESCRIPTION = "This cannot be undone. The lead is removed for everyone.";
const SEVERAL_LEADS_DESCRIPTION = "This cannot be undone. The leads are removed for everyone.";

export function LeadDeleteDialog({
  count,
  open,
  onOpenChange,
  onConfirm,
}: {
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}): React.ReactNode {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={count === 1 ? "Delete this lead?" : `Delete ${count} leads?`}
      description={count === 1 ? ONE_LEAD_DESCRIPTION : SEVERAL_LEADS_DESCRIPTION}
      confirmLabel="Delete"
      destructive
      onConfirm={onConfirm}
    />
  );
}
