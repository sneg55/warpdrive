"use client";
import { useRouter } from "next/navigation";
import type React from "react";
import { createContext, useContext, useState } from "react";
import { useActionError } from "@/components/shell/ActionErrorProvider";
import { actionErrorContent } from "@/components/shell/actionError";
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
import { dealActionErrorContent } from "./dealActionError";

export type ReportDealActionError = Reporter;

const DealActionErrorContext = createContext<ReportDealActionError | null>(null);

export function useDealActionError(): ReportDealActionError {
  const reportToApp = useActionError();
  return useContext(DealActionErrorContext) ?? reportToApp;
}

const RELOAD_ON: ReadonlySet<string> = new Set([
  ERROR_IDS.DEAL_PRECONDITION,
  ERROR_IDS.DEAL_CONVERT_ARCHIVED,
]);

export function DealActionErrorProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactNode {
  const router = useRouter();
  const [failure, setFailure] = useState<{ error: ClientError; copy?: ActionFailureCopy } | null>(
    null,
  );
  const report: ReportDealActionError = withActionTelemetry((e, copy) => {
    const error = asClientError(e) ?? { id: ERROR_IDS.UI_ERROR_UNIDENTIFIED };
    setFailure({ error, copy });
    if (RELOAD_ON.has(error.id)) router.refresh();
  }, "deal");
  const content =
    failure?.copy === undefined
      ? dealActionErrorContent(failure?.error)
      : actionErrorContent(failure.error, failure.copy);

  return (
    <DealActionErrorContext.Provider value={report}>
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
    </DealActionErrorContext.Provider>
  );
}
