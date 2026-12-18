"use client";
import type React from "react";
import { createContext, useContext, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ERROR_IDS } from "@/constants/errorIds";
import { withActionTelemetry } from "@/features/observability/resultSeam";
import type { ClientError } from "@/types/actionResult";
import { asClientError, type ReportedError } from "@/types/reportedError";
import { actionErrorContent } from "./actionError";

export type ReportActionError = (error?: ReportedError) => void;

const ActionErrorContext = createContext<ReportActionError>(() => {});

export function useActionError(): ReportActionError {
  return useContext(ActionErrorContext);
}

export function ActionErrorProvider({ children }: { children: React.ReactNode }): React.ReactNode {
  const [error, setError] = useState<ClientError | null>(null);
  const report: ReportActionError = withActionTelemetry(
    (e) => setError(asClientError(e) ?? { id: ERROR_IDS.UI_ERROR_UNIDENTIFIED }),
    "app",
  );
  const content = actionErrorContent(error ?? undefined);

  return (
    <ActionErrorContext.Provider value={report}>
      {children}
      <Dialog
        open={error !== null}
        onOpenChange={(open) => {
          if (!open) setError(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{content.title}</DialogTitle>
            <DialogDescription>{content.body}</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </ActionErrorContext.Provider>
  );
}
