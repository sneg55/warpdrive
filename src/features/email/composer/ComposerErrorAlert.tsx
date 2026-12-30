"use client";

import { Alert } from "@/components/ui/Alert";

interface ComposerErrorAlertProps {
  error: string | null;
  onDismiss: () => void;
}

export function ComposerErrorAlert({ error, onDismiss }: ComposerErrorAlertProps): React.ReactNode {
  if (error === null) return null;
  return (
    <Alert variant="destructive" className="flex items-start justify-between gap-2">
      <span>{error}</span>
      <button
        type="button"
        aria-label="Dismiss error"
        onClick={onDismiss}
        className="shrink-0 font-medium hover:opacity-70"
      >
        &times;
      </button>
    </Alert>
  );
}
