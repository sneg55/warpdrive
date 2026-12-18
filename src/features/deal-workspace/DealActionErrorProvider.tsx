"use client";
import { useRouter } from "next/navigation";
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
import { dealActionErrorContent } from "./dealActionError";

export type ReportDealActionError = (error?: ReportedError) => void;

const DealActionErrorContext = createContext<ReportDealActionError>(() => {});

export function useDealActionError(): ReportDealActionError {
  return useContext(DealActionErrorContext);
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
  const [error, setError] = useState<ClientError | null>(null);
  const report: ReportDealActionError = withActionTelemetry((e) => {
    const client = asClientError(e) ?? { id: ERROR_IDS.UI_ERROR_UNIDENTIFIED };
    setError(client);
    if (RELOAD_ON.has(client.id)) router.refresh();
  }, "deal");
  const content = dealActionErrorContent(error ?? undefined);

  return (
    <DealActionErrorContext.Provider value={report}>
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
    </DealActionErrorContext.Provider>
  );
}
