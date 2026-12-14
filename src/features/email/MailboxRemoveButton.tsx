"use client";
import type React from "react";
import { EMAIL_SYNC_STRINGS } from "@/app/(app)/settings/email-sync/strings";
import { Button } from "@/components/ui/Button";
import { Tip } from "@/components/ui/tooltip";

export function MailboxRemoveButton({
  connected,
  pending,
  onClick,
}: {
  connected: boolean;
  pending: boolean;
  onClick: () => void;
}): React.ReactNode {
  const button = (
    <Button type="button" variant="destructive" disabled={pending || connected} onClick={onClick}>
      {pending ? EMAIL_SYNC_STRINGS.removing : EMAIL_SYNC_STRINGS.remove}
    </Button>
  );
  if (!connected) return button;
  return (
    <Tip label={EMAIL_SYNC_STRINGS.disconnectFirst}>
      <span className="inline-flex cursor-not-allowed rounded-md">{button}</span>
    </Tip>
  );
}
