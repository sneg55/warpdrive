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
import { type Reporter, withActionTelemetry } from "@/features/observability/resultSeam";
import type { ActionFailureCopy } from "@/lib/actionFailure";
import type { ClientError } from "@/types/actionResult";
import { asClientError } from "@/types/reportedError";
import { actionErrorContent } from "./actionError";

export type ReportActionError = Reporter;

const ActionErrorContext = createContext<ReportActionError>(() => {});

export function useActionError(): ReportActionError {
  return useContext(ActionErrorContext);
}

export function ActionErrorProvider({ children }: { children: React.ReactNode }): React.ReactNode {
  const [failure, setFailure] = useState<{ error: ClientError; copy?: ActionFailureCopy } | null>(
    null,
  );
  const report: ReportActionError = withActionTelemetry(
    (e, copy) =>
      setFailure({ error: asClientError(e) ?? { id: ERROR_IDS.UI_ERROR_UNIDENTIFIED }, copy }),
    "app",
  );
  const content = actionErrorContent(failure?.error, failure?.copy);

  return (
    <ActionErrorContext.Provider value={report}>
      {children}
      <Dialog
        open={failure !== null}
        onOpenChange={(open) => {
          if (!open) setFailure(null);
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
